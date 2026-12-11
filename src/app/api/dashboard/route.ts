import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import "@/models/Customer";
import "@/models/User";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { getProductsStockSummary } from "@/lib/stock";
import { getIstDayBounds } from "@/lib/totals";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

// GET /api/dashboard - Metrics cards, stuck orders (>7d), low stock & 10 recent orders
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { searchParams } = req.nextUrl;
    const filterOwnerId = searchParams.get("ownerId")?.trim();

    await connectDB();

    const baseFilter: Record<string, unknown> = {
      ...ownerScope(user),
    };

    if (user.role === "admin" && filterOwnerId && mongoose.Types.ObjectId.isValid(filterOwnerId)) {
      baseFilter.ownerId = new mongoose.Types.ObjectId(filterOwnerId);
    }

    const openFilter = { ...baseFilter, status: "OPEN" };

    const nowMs = Date.now();
    const { start: todayStart, end: todayEnd } = getIstDayBounds();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    const [
      allOpenOrders,
      stageCountsAgg,
      recentOrders,
      lowStockProducts,
    ] = await Promise.all([
      Order.find(
        openFilter,
        "quotationNo customerId stage grandTotal advanceRequiredPercent nextFollowUpDate manufacturing items stageDates createdAt updatedAt"
      )
        .populate("customerId", "name")
        .lean(),
      Order.aggregate([
        { $match: openFilter },
        { $group: { _id: "$stage", count: { $sum: 1 }, totalVal: { $sum: "$grandTotal" } } },
      ]),
      Order.find(baseFilter)
        .populate("customerId", "name phone city")
        .populate("ownerId", "name")
        .sort({ updatedAt: -1 })
        .limit(10)
        .lean(),
      getProductsStockSummary({ lowStockOnly: true, activeOnly: true }),
    ]);

    // Stage counts map
    const stageCounts: Record<string, { count: number; totalVal: number }> = {
      QUOTATION: { count: 0, totalVal: 0 },
      ADVANCE: { count: 0, totalVal: 0 },
      MANUFACTURING: { count: 0, totalVal: 0 },
      SHIPPING: { count: 0, totalVal: 0 },
      DELIVERED: { count: 0, totalVal: 0 },
    };

    stageCountsAgg.forEach((sc) => {
      if (sc._id && stageCounts[sc._id]) {
        stageCounts[sc._id] = { count: sc.count, totalVal: sc.totalVal };
      }
    });

    // Compute Follow-up counts, ready-to-dispatch, and orders stuck in a stage > 7 days
    let todayFollowUpsCount = 0;
    let lateFollowUpsCount = 0;
    let readyToShipCount = 0;
    const stuckOrders: Array<{
      id: string;
      quotationNo: string;
      partyName: string;
      stage: string;
      daysInStage: number;
    }> = [];

    allOpenOrders.forEach((o) => {
      if (o.nextFollowUpDate) {
        const nextD = new Date(o.nextFollowUpDate);
        if (nextD < todayStart) lateFollowUpsCount++;
        else if (nextD <= todayEnd) todayFollowUpsCount++;
      }

      const hasReadyItems =
        Array.isArray(o.items) &&
        o.items.some((it) => Math.max(0, (it.producedQty || 0) - (it.dispatchedQty || 0)) > 0);

      if (
        (o.stage === "MANUFACTURING" && (o.manufacturing?.progressPercent || 0) === 100) ||
        (o.stage !== "DELIVERED" && hasReadyItems)
      ) {
        readyToShipCount++;
      }

      if (o.stage !== "DELIVERED") {
        const stageKey = o.stage.toLowerCase() as keyof typeof o.stageDates;
        const stageStartedAt = o.stageDates?.[stageKey] || o.createdAt || o.updatedAt;
        const daysInStage = Math.floor((nowMs - new Date(stageStartedAt).getTime()) / (1000 * 60 * 60 * 24));
        if (nowMs - new Date(stageStartedAt).getTime() > sevenDaysMs) {
          const cObj = o.customerId as unknown as { name?: string } | null;
          stuckOrders.push({
            id: o._id.toString(),
            quotationNo: o.quotationNo,
            partyName: cObj?.name || "—",
            stage: o.stage,
            daysInStage,
          });
        }
      }
    });

    stuckOrders.sort((a, b) => b.daysInStage - a.daysInStage);

    // Advance Pending & Balance Pending calculation
    const openOrderIds = allOpenOrders.map((o) => o._id);
    const paymentsAgg = openOrderIds.length
      ? await Payment.aggregate([
          { $match: { orderId: { $in: openOrderIds } } },
          { $group: { _id: "$orderId", totalPaid: { $sum: "$amount" } } },
        ])
      : [];

    const paymentMap = new Map(paymentsAgg.map((p) => [p._id.toString(), p.totalPaid]));

    let advancePendingCount = 0;
    let advancePendingAmount = 0;
    let balancePendingAmount = 0;

    allOpenOrders.forEach((o) => {
      const paid = paymentMap.get(o._id.toString()) || 0;
      const balance = Math.max(0, o.grandTotal - paid);
      balancePendingAmount += balance;

      if (o.stage === "QUOTATION" || o.stage === "ADVANCE") {
        const requiredAdv = Math.round(o.grandTotal * ((o.advanceRequiredPercent || 50) / 100));
        const neededAdvance = Math.max(0, requiredAdv - paid);
        if (neededAdvance > 0) {
          advancePendingCount++;
          advancePendingAmount += neededAdvance;
        }
      }
    });

    const formattedRecent = recentOrders.map((o) => {
      const cust = o.customerId as unknown as { _id: mongoose.Types.ObjectId; name: string; phone: string; city?: string } | null;
      const owner = o.ownerId as unknown as { name: string } | null;
      const paid = paymentMap.get(o._id.toString()) || 0;
      const stageKey = o.stage.toLowerCase() as keyof typeof o.stageDates;
      const stageStartedAt = o.stageDates?.[stageKey] || o.createdAt || o.updatedAt;
      const ageDays = Math.max(
        0,
        Math.floor((nowMs - new Date(stageStartedAt).getTime()) / (1000 * 60 * 60 * 24))
      );
      const isStuck = o.status === "OPEN" && o.stage !== "DELIVERED" && ageDays > 7;

      return {
        id: o._id.toString(),
        quotationNo: o.quotationNo,
        partyName: cust?.name || "—",
        phone: cust?.phone || "",
        city: cust?.city || "",
        grandTotal: o.grandTotal,
        paid,
        balance: Math.max(0, o.grandTotal - paid),
        stage: o.stage,
        status: o.status,
        ageDays,
        isStuck,
        ownerName: owner?.name || "—",
        updatedAt: o.updatedAt,
      };
    });

    return NextResponse.json({
      ok: true,
      data: {
        todayFollowUpsCount,
        lateFollowUpsCount,
        stageCounts,
        advancePendingCount,
        advancePendingAmount: Math.round(advancePendingAmount),
        balancePendingAmount: Math.round(balancePendingAmount),
        readyToShipCount,
        lowStockCount: lowStockProducts.length,
        stuckOrdersCount: stuckOrders.length,
        stuckOrders: stuckOrders.slice(0, 10),
        recentOrders: formattedRecent,
      },
    });
  } catch (error) {
    console.error("Error computing dashboard:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to load dashboard data" } },
      { status: 500 }
    );
  }
}

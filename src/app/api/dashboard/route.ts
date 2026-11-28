import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import "@/models/Customer";
import "@/models/User";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

// GET /api/dashboard - Metrics cards + 10 recent orders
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

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

    const [
      allOpenOrders,
      stageCountsAgg,
      recentOrders,
    ] = await Promise.all([
      Order.find(openFilter, "stage grandTotal advanceRequiredPercent nextFollowUpDate manufacturing").lean(),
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

    // Compute Follow-up counts
    let todayFollowUpsCount = 0;
    let lateFollowUpsCount = 0;
    let readyToShipCount = 0;

    allOpenOrders.forEach((o) => {
      if (o.nextFollowUpDate) {
        const nextD = new Date(o.nextFollowUpDate);
        if (nextD < todayStart) lateFollowUpsCount++;
        else if (nextD <= todayEnd) todayFollowUpsCount++;
      }

      if (o.stage === "MANUFACTURING" && (o.manufacturing?.progressPercent || 0) === 100) {
        readyToShipCount++;
      }
    });

    // Advance Pending & Balance Pending calculation
    const openOrderIds = allOpenOrders.map((o) => o._id);
    const paymentsAgg = await Payment.aggregate([
      { $match: { orderId: { $in: openOrderIds } } },
      { $group: { _id: "$orderId", totalPaid: { $sum: "$amount" } } },
    ]);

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
        recentOrders: formattedRecent,
      },
    });
  } catch (error) {
    console.error("Error computing dashboard:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Dashboard data load nahi ho paya" } },
      { status: 500 }
    );
  }
}

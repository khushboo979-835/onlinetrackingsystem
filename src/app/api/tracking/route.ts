import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Customer } from "@/models/Customer";
import { Activity } from "@/models/Activity";
import { Shipment } from "@/models/Shipment";
import { User } from "@/models/User";
import { deriveItemStatus } from "@/lib/stages";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { normalizePhone } from "@/lib/validators/customer";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

// GET /api/tracking - Internal live tracking board
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { searchParams } = req.nextUrl;
    const search = searchParams.get("search")?.trim() || "";
    const stage = searchParams.get("stage")?.trim() || "ALL";
    const delayedOnly = searchParams.get("delayed") === "true";
    const filterOwnerId = searchParams.get("ownerId")?.trim() || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "25", 10)));
    const skip = (page - 1) * limit;

    await connectDB();

    const baseFilter: Record<string, unknown> = {
      ...ownerScope(user),
      status: "OPEN",
    };

    if (stage && stage !== "ALL") {
      baseFilter.stage = stage;
    }

    if (user.role === "admin" && filterOwnerId && mongoose.Types.ObjectId.isValid(filterOwnerId)) {
      baseFilter.ownerId = new mongoose.Types.ObjectId(filterOwnerId);
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(escaped, "i");
      const phoneDigits = normalizePhone(search);
      const custOr: Array<Record<string, unknown>> = [
        { name: searchRegex },
        { contactPerson: searchRegex },
        { city: searchRegex },
        { phone: searchRegex },
      ];
      if (phoneDigits.length >= 4) {
        const tailRegex = new RegExp(phoneDigits.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        custOr.push({ phone: tailRegex }, { whatsapp: tailRegex });
      }

      const matchingCustomers = await Customer.find(
        {
          ...ownerScope(user),
          $or: custOr,
        },
        "_id"
      ).lean();

      const customerIds = matchingCustomers.map((c) => c._id);

      baseFilter.$or = [
        { quotationNo: searchRegex },
        { invoiceNo: searchRegex },
        { "items.description": searchRegex },
        { customerId: { $in: customerIds } },
      ];
    }

    // Fetch matching open orders sorted by most recently updated
    const allOrders = await Order.find(baseFilter)
      .populate("customerId", "name contactPerson phone whatsapp city state")
      .populate("ownerId", "name email")
      .sort({ updatedAt: -1 })
      .lean();

    const nowMs = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    const enriched = allOrders.map((o) => {
      const stageKey = o.stage.toLowerCase() as keyof typeof o.stageDates;
      const stageStartedAt = o.stageDates?.[stageKey] || o.createdAt || o.updatedAt;
      const ageDays = Math.max(
        0,
        Math.floor((nowMs - new Date(stageStartedAt).getTime()) / (1000 * 60 * 60 * 24))
      );
      const stuckInStage =
        o.stage !== "DELIVERED" && nowMs - new Date(stageStartedAt).getTime() > sevenDaysMs;
      const followUpOverdue =
        Boolean(o.nextFollowUpDate) &&
        o.stage !== "DELIVERED" &&
        new Date(o.nextFollowUpDate as Date).getTime() < nowMs;
      const isDelayed = stuckInStage || followUpOverdue;

      return {
        raw: o,
        ageDays,
        isDelayed,
      };
    });

    const filtered = delayedOnly ? enriched.filter((e) => e.isDelayed) : enriched;
    const total = filtered.length;
    const paged = filtered.slice(skip, skip + limit);
    const pagedIds = paged.map((p) => p.raw._id);

    // Fetch latest Activity & Shipment summary for paged orders cleanly (no N+1)
    const [latestActivities, shipmentAgg] = pagedIds.length
      ? await Promise.all([
          Activity.aggregate([
            { $match: { orderId: { $in: pagedIds } } },
            { $sort: { at: -1 } },
            {
              $group: {
                _id: "$orderId",
                lastAction: { $first: "$action" },
                lastAt: { $first: "$at" },
                byUserId: { $first: "$byUserId" },
              },
            },
          ]),
          Shipment.aggregate([
            { $match: { orderId: { $in: pagedIds } } },
            {
              $group: {
                _id: "$orderId",
                totalShipments: { $sum: 1 },
                deliveredShipments: {
                  $sum: { $cond: [{ $eq: ["$status", "DELIVERED"] }, 1, 0] },
                },
              },
            },
          ]),
        ])
      : [[], []];

    const activityUserIds = latestActivities
      .map((a) => a.byUserId)
      .filter((id): id is mongoose.Types.ObjectId => Boolean(id));

    const activityUsers = activityUserIds.length
      ? await User.find({ _id: { $in: activityUserIds } }, "name").lean()
      : [];
    const userNameMap = new Map(activityUsers.map((u) => [u._id.toString(), u.name]));
    const activityMap = new Map(
      latestActivities.map((a) => [
        a._id.toString(),
        {
          action: a.lastAction as string,
          at: a.lastAt as Date,
          byName: a.byUserId ? userNameMap.get(a.byUserId.toString()) || "" : "",
        },
      ])
    );
    const shipmentMap = new Map(
      shipmentAgg.map((s) => [
        s._id.toString(),
        {
          total: s.totalShipments as number,
          delivered: s.deliveredShipments as number,
        },
      ])
    );

    const formatted = paged.map(({ raw: o, ageDays, isDelayed }) => {
      const oid = o._id.toString();
      const cust = o.customerId as unknown as {
        _id: mongoose.Types.ObjectId;
        name: string;
        contactPerson?: string;
        phone: string;
        whatsapp?: string;
        city?: string;
        state?: string;
      } | null;
      const owner = o.ownerId as unknown as {
        _id: mongoose.Types.ObjectId;
        name: string;
        email: string;
      } | null;

      const latestAct = activityMap.get(oid);
      const shipStats = shipmentMap.get(oid) || { total: 0, delivered: 0 };

      return {
        id: oid,
        quotationNo: o.quotationNo,
        invoiceNo: o.invoiceNo || null,
        quotationDate: o.quotationDate,
        stage: o.stage,
        stageDates: o.stageDates || {},
        ageDays,
        isDelayed,
        customer: cust
          ? {
              id: cust._id.toString(),
              name: cust.name,
              phone: cust.phone,
              whatsapp: cust.whatsapp || "",
              city: cust.city || "",
              state: cust.state || "",
            }
          : null,
        owner: owner
          ? {
              id: owner._id.toString(),
              name: owner.name,
            }
          : null,
        manufacturing: {
          progressPercent: o.manufacturing?.progressPercent || 0,
        },
        shipments: shipStats,
        items: o.items.map((it) => {
          const producedQty = it.producedQty || 0;
          const dispatchedQty = it.dispatchedQty || 0;
          const readyQty = Math.max(0, Math.round((producedQty - dispatchedQty) * 100) / 100);
          return {
            id: it._id?.toString() || "",
            description: it.description,
            size: it.size || "",
            qty: it.qty,
            unit: it.unit,
            producedQty,
            readyQty,
            dispatchedQty,
            itemStatus: it.itemStatus || deriveItemStatus(it.qty, producedQty, dispatchedQty),
          };
        }),
        lastUpdatedAt: latestAct?.at || o.updatedAt,
        lastUpdatedBy: latestAct?.byName || owner?.name || "System",
        lastAction: latestAct?.action || "UPDATED",
      };
    });

    const staffList =
      user.role === "admin"
        ? (
            await User.find({ isActive: true }, "name email role")
              .sort({ name: 1 })
              .lean()
          ).map((u) => ({ id: u._id.toString(), name: u.name, role: u.role }))
        : [];

    return NextResponse.json({
      ok: true,
      data: {
        orders: formatted,
        total,
        page,
        limit,
        staffList,
      },
    });
  } catch (error) {
    console.error("Error fetching tracking board:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to load tracking data" } },
      { status: 500 }
    );
  }
}

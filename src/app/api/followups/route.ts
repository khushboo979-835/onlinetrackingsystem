import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { FollowUp } from "@/models/FollowUp";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

// GET /api/followups - Pipeline: Overdue, Today, Next 7 days
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { searchParams } = req.nextUrl;
    const filterOwnerId = searchParams.get("ownerId")?.trim();

    await connectDB();

    const baseFilter: Record<string, unknown> = {
      status: "OPEN",
      ...ownerScope(user),
    };

    if (user.role === "admin" && filterOwnerId && mongoose.Types.ObjectId.isValid(filterOwnerId)) {
      baseFilter.ownerId = new mongoose.Types.ObjectId(filterOwnerId);
    }

    // Only orders that have nextFollowUpDate defined
    baseFilter.nextFollowUpDate = { $exists: true, $ne: null };

    const orders = await Order.find(baseFilter)
      .populate("customerId", "name contactPerson phone whatsapp city")
      .populate("ownerId", "name email")
      .sort({ nextFollowUpDate: 1 })
      .lean();

    // Get today's start and end in IST
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    const sevenDaysLater = new Date(todayEnd.getTime() + 7 * 24 * 60 * 60 * 1000);

    // Fetch last follow-up notes for these orders in one query
    const orderIds = orders.map((o) => o._id);
    const lastFollowUps = await FollowUp.aggregate([
      { $match: { orderId: { $in: orderIds } } },
      { $sort: { doneAt: -1 } },
      {
        $group: {
          _id: "$orderId",
          lastNote: { $first: "$note" },
          lastDoneAt: { $first: "$doneAt" },
          lastMode: { $first: "$mode" },
        },
      },
    ]);

    const followUpMap = new Map(
      lastFollowUps.map((f) => [f._id.toString(), f])
    );

    const formattedOrders = orders.map((o) => {
      const cust = o.customerId as unknown as {
        _id: mongoose.Types.ObjectId;
        name: string;
        contactPerson?: string;
        phone: string;
        whatsapp?: string;
        city?: string;
      } | null;

      const owner = o.ownerId as unknown as { _id: mongoose.Types.ObjectId; name: string } | null;
      const lastF = followUpMap.get(o._id.toString());
      const nextDate = o.nextFollowUpDate ? new Date(o.nextFollowUpDate) : null;

      return {
        id: o._id.toString(),
        quotationNo: o.quotationNo,
        stage: o.stage,
        grandTotal: o.grandTotal,
        customer: cust
          ? {
              id: cust._id.toString(),
              name: cust.name,
              contactPerson: cust.contactPerson || "",
              phone: cust.phone,
              whatsapp: cust.whatsapp || "",
              city: cust.city || "",
            }
          : null,
        owner: owner ? { id: owner._id.toString(), name: owner.name } : null,
        nextFollowUpDate: o.nextFollowUpDate,
        lastNote: lastF?.lastNote || "",
        lastDoneAt: lastF?.lastDoneAt || null,
        lastMode: lastF?.lastMode || "",
        isLate: nextDate ? nextDate < todayStart : false,
        isToday: nextDate ? nextDate >= todayStart && nextDate <= todayEnd : false,
        isUpcoming: nextDate ? nextDate > todayEnd && nextDate <= sevenDaysLater : false,
      };
    });

    const late = formattedOrders.filter((o) => o.isLate);
    const today = formattedOrders.filter((o) => o.isToday);
    const upcoming7 = formattedOrders.filter((o) => o.isUpcoming);

    return NextResponse.json({
      ok: true,
      data: {
        late,
        today,
        upcoming7,
        counts: {
          late: late.length,
          today: today.length,
          upcoming7: upcoming7.length,
        },
      },
    });
  } catch (error) {
    console.error("Error fetching follow-ups pipeline:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to load follow-ups pipeline" } },
      { status: 500 }
    );
  }
}

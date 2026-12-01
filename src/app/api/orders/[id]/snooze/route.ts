import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { snoozeSchema } from "@/lib/validators/followup";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/orders/[id]/snooze - Quick snooze follow-up by 1, 3, or 7 days
export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    const body = await req.json();
    const parsed = snoozeSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse("Invalid snooze options");
    }

    const { days, customDate } = parsed.data;

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    let newNextDate: Date;
    const now = new Date();

    if (days === "custom" && customDate) {
      newNextDate = new Date(customDate);
    } else {
      const numDays = parseInt(days, 10) || 1;
      newNextDate = new Date(now.getTime() + numDays * 24 * 60 * 60 * 1000);
    }

    order.nextFollowUpDate = newNextDate;
    await order.save();

    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      action: "FOLLOWUP_SNOOZED",
      byUserId: new mongoose.Types.ObjectId(user.id),
      meta: {
        snoozeDays: days,
        newNextDate,
      },
      at: now,
    });

    return NextResponse.json({
      ok: true,
      data: {
        orderId: order._id.toString(),
        nextFollowUpDate: order.nextFollowUpDate,
      },
    });
  } catch (error) {
    console.error("Error snoozing follow-up:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to snooze follow-up" } },
      { status: 500 }
    );
  }
}

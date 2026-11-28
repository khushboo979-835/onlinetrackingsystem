import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { FollowUp } from "@/models/FollowUp";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { followUpSchema } from "@/lib/validators/followup";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/orders/[id]/followups - Get chronological follow-up timeline for this order
export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order nahi mila");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order nahi mila");
    }

    const followups = await FollowUp.find({ orderId: order._id })
      .sort({ doneAt: -1 })
      .lean();

    return NextResponse.json({
      ok: true,
      data: followups.map((f) => ({
        id: f._id.toString(),
        doneAt: f.doneAt,
        mode: f.mode,
        note: f.note,
        outcome: f.outcome || "",
        nextDate: f.nextDate,
        createdAt: f.createdAt,
      })),
    });
  } catch (error) {
    console.error("Error fetching order followups:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Follow-ups fetch karne me samasya aayi" } },
      { status: 500 }
    );
  }
}

// POST /api/orders/[id]/followups - Record follow-up done, auto-update nextFollowUpDate and log activity
export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order nahi mila");
    }

    const body = await req.json();
    const parsed = followUpSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid follow-up data");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order nahi mila");
    }

    const { mode, note, outcome, nextDate } = parsed.data;

    // Requirement: nextDate REQUIRED unless order is delivered/closed
    const isOrderClosed = order.stage === "DELIVERED" || order.status !== "OPEN";
    if (!isOrderClosed && !nextDate) {
      return badRequestResponse("Agli follow-up tareekh (nextDate) daalna zaroori hai");
    }

    const parsedNextDate = nextDate ? new Date(nextDate) : undefined;

    const newFollowUp = await FollowUp.create({
      ownerId: order.ownerId,
      orderId: order._id,
      customerId: order.customerId,
      doneAt: new Date(),
      mode,
      note: note.trim(),
      outcome: outcome?.trim(),
      nextDate: parsedNextDate,
    });

    // Auto-update order.nextFollowUpDate
    if (parsedNextDate) {
      order.nextFollowUpDate = parsedNextDate;
      await order.save();
    }

    // Write Activity Log
    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      action: "FOLLOWUP_DONE",
      byUserId: new mongoose.Types.ObjectId(user.id),
      meta: {
        mode,
        note: note.trim(),
        outcome: outcome?.trim(),
        nextDate: parsedNextDate,
      },
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: {
        id: newFollowUp._id.toString(),
        mode: newFollowUp.mode,
        note: newFollowUp.note,
        outcome: newFollowUp.outcome,
        nextDate: newFollowUp.nextDate,
        orderNextFollowUpDate: order.nextFollowUpDate,
      },
    });
  } catch (error) {
    console.error("Error creating order followup:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Follow-up record nahi ho paya" } },
      { status: 500 }
    );
  }
}

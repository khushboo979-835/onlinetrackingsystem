import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { paymentSchema } from "@/lib/validators/payment";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; paymentId: string }>;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

// Helper to check 24h owner or admin permission
function canModifyPayment(payment: { ownerId: mongoose.Types.ObjectId; createdAt: Date }, user: { id: string; role: string }) {
  if (user.role === "admin") {
    return { allowed: true };
  }

  const isOwner = payment.ownerId.toString() === user.id;
  if (!isOwner) {
    return { allowed: false, notFound: true };
  }

  const ageMs = Date.now() - new Date(payment.createdAt).getTime();
  if (ageMs > TWENTY_FOUR_HOURS_MS) {
    return {
      allowed: false,
      notFound: false,
      message: "Payment darj hone ke 24 ghante baad sirf Admin hi ise edit ya delete kar sakte hain.",
    };
  }

  return { allowed: true };
}

// PATCH /api/orders/[id]/payments/[paymentId] - Edit payment
export async function PATCH(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id, paymentId } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(paymentId)) {
      return notFoundResponse("Payment nahi mila");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order nahi mila");
    }

    const payment = await Payment.findOne({
      _id: new mongoose.Types.ObjectId(paymentId),
      orderId: order._id,
    });

    if (!payment) {
      return notFoundResponse("Payment nahi mila");
    }

    const perm = canModifyPayment(payment, user);
    if (!perm.allowed) {
      if (perm.notFound) return notFoundResponse("Payment nahi mila");
      return badRequestResponse(perm.message || "Aap is payment ko edit nahi kar sakte");
    }

    const body = await req.json();
    const parsed = paymentSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid payment data");
    }

    const { type, amount, mode, referenceNo, receivedDate, note } = parsed.data;
    const oldAmount = payment.amount;

    payment.type = type;
    payment.amount = Math.round(amount * 100) / 100;
    payment.mode = mode;
    if (referenceNo !== undefined) payment.referenceNo = referenceNo;
    if (receivedDate) payment.receivedDate = new Date(receivedDate);
    if (note !== undefined) payment.note = note;

    await payment.save();

    // Log Activity
    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      action: "PAYMENT_UPDATED",
      byUserId: new mongoose.Types.ObjectId(user.id),
      meta: {
        paymentId: payment._id,
        previousAmount: oldAmount,
        newAmount: payment.amount,
        type: payment.type,
        mode: payment.mode,
      },
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: {
        id: payment._id.toString(),
        type: payment.type,
        amount: payment.amount,
        mode: payment.mode,
        referenceNo: payment.referenceNo,
        receivedDate: payment.receivedDate,
        note: payment.note,
      },
    });
  } catch (error) {
    console.error("Error editing payment:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Payment update nahi ho paya" } },
      { status: 500 }
    );
  }
}

// DELETE /api/orders/[id]/payments/[paymentId] - Delete payment
export async function DELETE(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id, paymentId } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(paymentId)) {
      return notFoundResponse("Payment nahi mila");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order nahi mila");
    }

    const payment = await Payment.findOne({
      _id: new mongoose.Types.ObjectId(paymentId),
      orderId: order._id,
    });

    if (!payment) {
      return notFoundResponse("Payment nahi mila");
    }

    const perm = canModifyPayment(payment, user);
    if (!perm.allowed) {
      if (perm.notFound) return notFoundResponse("Payment nahi mila");
      return badRequestResponse(perm.message || "Aap is payment ko delete nahi kar sakte");
    }

    const deletedAmount = payment.amount;
    const deletedType = payment.type;

    await Payment.deleteOne({ _id: payment._id });

    // Log Activity
    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      action: "PAYMENT_DELETED",
      byUserId: new mongoose.Types.ObjectId(user.id),
      meta: {
        paymentId: payment._id,
        amount: deletedAmount,
        type: deletedType,
      },
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: { message: "Payment safaltapoorvak delete ho gaya" },
    });
  } catch (error) {
    console.error("Error deleting payment:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Payment delete nahi ho paya" } },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { paymentSchema } from "@/lib/validators/payment";
import { extractIdempotencyKey, findIdempotentReplay, saveIdempotentResponse } from "@/lib/idempotency";
import { runInTransaction } from "@/lib/dbTransaction";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/orders/[id]/payments - List payments for order
export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    const payments = await Payment.find({ orderId: order._id })
      .sort({ receivedDate: -1 })
      .lean();

    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balance = Math.max(0, order.grandTotal - totalPaid);

    return NextResponse.json({
      ok: true,
      data: {
        payments: payments.map((p) => ({
          id: p._id.toString(),
          type: p.type,
          amount: p.amount,
          mode: p.mode,
          referenceNo: p.referenceNo || "",
          receivedDate: p.receivedDate,
          note: p.note || "",
          createdAt: p.createdAt,
        })),
        grandTotal: order.grandTotal,
        totalPaid,
        balance,
      },
    });
  } catch (error) {
    console.error("Error fetching payments:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to load payments" } },
      { status: 500 }
    );
  }
}

// POST /api/orders/[id]/payments - Record new payment
export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    const body = await req.json();
    const idemKey = extractIdempotencyKey(req, body?.idempotencyKey);
    await connectDB();

    const replay = await findIdempotentReplay(idemKey, user.id, `CREATE_PAYMENT:${id}`);
    if (replay) return replay;

    const parsed = paymentSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid payment data");
    }

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    const { type, amount, mode, referenceNo, receivedDate, note } = parsed.data;
    const roundedAmount = Math.round(amount * 100) / 100;
    const parsedDate = receivedDate ? new Date(receivedDate) : new Date();
    let stageAutoAdvanced = false;

    const newPayment = await runInTransaction(async (session) => {
      const [createdPayment] = await Payment.create(
        [
          {
            ownerId: order.ownerId,
            orderId: order._id,
            type,
            amount: roundedAmount,
            mode,
            referenceNo,
            receivedDate: parsedDate,
            note,
          },
        ],
        session ? { session } : undefined
      );

      // Auto-advance stage from QUOTATION to ADVANCE if an ADVANCE payment is received
      if (order.stage === "QUOTATION" && type === "ADVANCE") {
        order.stage = "ADVANCE";
        if (!order.stageDates) order.stageDates = {};
        order.stageDates.advance = parsedDate;
        order.nextFollowUpDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
        order.version = (order.version || 1) + 1;
        await order.save(session ? { session } : undefined);
        stageAutoAdvanced = true;

        await Activity.create(
          [
            {
              ownerId: order.ownerId,
              orderId: order._id,
              action: "STAGE_CHANGE",
              fromStage: "QUOTATION",
              toStage: "ADVANCE",
              byUserId: new mongoose.Types.ObjectId(user.id),
              meta: { reason: "Advance payment received", paymentId: createdPayment._id },
              at: new Date(),
            },
          ],
          session ? { session } : undefined
        );
      }

      await Activity.create(
        [
          {
            ownerId: order.ownerId,
            orderId: order._id,
            action: "PAYMENT_RECEIVED",
            byUserId: new mongoose.Types.ObjectId(user.id),
            meta: {
              paymentId: createdPayment._id,
              amount: roundedAmount,
              type,
              mode,
              referenceNo,
            },
            at: new Date(),
          },
        ],
        session ? { session } : undefined
      );

      return createdPayment;
    });

    const responsePayload = {
      ok: true,
      data: {
        id: newPayment._id.toString(),
        amount: newPayment.amount,
        type: newPayment.type,
        stageAutoAdvanced,
        newStage: order.stage,
      },
    };

    await saveIdempotentResponse(idemKey, user.id, `CREATE_PAYMENT:${id}`, 200, responsePayload);

    return NextResponse.json(responsePayload);
  } catch (error) {
    console.error("Error creating payment:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to save payment" } },
      { status: 500 }
    );
  }
}

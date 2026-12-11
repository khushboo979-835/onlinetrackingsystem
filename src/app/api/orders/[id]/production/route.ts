import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Activity } from "@/models/Activity";
import { recordStockMovement } from "@/lib/stock";
import { deriveItemStatus } from "@/lib/stages";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { extractIdempotencyKey, findIdempotentReplay, saveIdempotentResponse } from "@/lib/idempotency";
import { runInTransaction } from "@/lib/dbTransaction";
import mongoose from "mongoose";
import { z } from "zod";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const productionLogSchema = z.object({
  itemIndex: z.number().int().min(0).optional(),
  orderItemId: z.string().optional(),
  qty: z.coerce.number().positive("Production quantity must be greater than 0"),
  note: z.string().trim().optional(),
  overrideReason: z.string().trim().optional(),
});

export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    const body = await req.json();
    const parsed = productionLogSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.issues[0]?.message || "Invalid production log data");
    }

    await connectDB();

    const idempotencyKey = extractIdempotencyKey(req);
    if (idempotencyKey) {
      const replay = await findIdempotentReplay(idempotencyKey, user.id, "LOG_PRODUCTION");
      if (replay) return replay;
    }

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found or outside your access scope");
    }

    if (order.status !== "OPEN") {
      return badRequestResponse(`Cannot log production on a Cancelled or Lost order (${order.status})`);
    }

    // Enforce advance check before starting manufacturing unless Admin overrides with reason
    if (order.stage === "QUOTATION") {
      const advanceAgg = await Payment.aggregate([
        { $match: { orderId: order._id, type: "ADVANCE" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]);
      const totalAdvance = advanceAgg[0]?.total || 0;
      if (totalAdvance <= 0) {
        if (!(user.role === "admin" && parsed.data.overrideReason?.trim())) {
          return badRequestResponse(
            "Record at least one Advance payment before starting production (or Admin override with reason)."
          );
        }
      }
    }

    // Find the target order item
    let targetIndex = -1;
    if (parsed.data.orderItemId) {
      targetIndex = order.items.findIndex(
        (it) => it._id?.toString() === parsed.data.orderItemId
      );
    }
    if (targetIndex === -1 && parsed.data.itemIndex !== undefined) {
      targetIndex = parsed.data.itemIndex;
    }

    if (targetIndex < 0 || targetIndex >= order.items.length) {
      return badRequestResponse("Please select an order item");
    }

    const item = order.items[targetIndex];
    const currentProduced = item.producedQty || 0;
    const newProducedQty = Math.round((currentProduced + parsed.data.qty) * 100) / 100;

    if (newProducedQty > item.qty + 0.001) {
      const maxRemaining = Math.max(0, Math.round((item.qty - currentProduced) * 100) / 100);
      return badRequestResponse(
        `Produced quantity cannot exceed ordered quantity (${item.qty} ${item.unit}). Remaining to produce: ${maxRemaining} ${item.unit}.`
      );
    }

    item.producedQty = Math.min(item.qty, newProducedQty);
    item.readyQty = Math.max(0, Math.round((item.producedQty - (item.dispatchedQty || 0)) * 100) / 100);
    item.itemStatus = deriveItemStatus(item.qty, item.producedQty, item.dispatchedQty || 0);

    // Append to production notes
    if (!item.productionNotes) {
      item.productionNotes = [];
    }
    item.productionNotes.push({
      date: new Date(),
      qty: parsed.data.qty,
      note: parsed.data.note || "Production recorded",
      byUserId: new mongoose.Types.ObjectId(user.id),
    });

    // Recalculate order-level manufacturing progress percent
    let totalOrdered = 0;
    let totalProduced = 0;
    for (const it of order.items) {
      totalOrdered += it.qty || 0;
      totalProduced += Math.min(it.qty || 0, it.producedQty || 0);
    }
    const progressPercent = totalOrdered > 0 ? Math.min(100, Math.round((totalProduced / totalOrdered) * 100)) : 0;

    if (!order.manufacturing) {
      order.manufacturing = { progressPercent: 0 };
    }
    order.manufacturing.progressPercent = progressPercent;
    if (progressPercent >= 100 && !order.manufacturing.readyDate) {
      order.manufacturing.readyDate = new Date();
    }

    // If order was in ADVANCE (or QUOTATION via admin override) and production started, advance to MANUFACTURING
    if ((order.stage === "ADVANCE" || order.stage === "QUOTATION") && progressPercent > 0) {
      order.stage = "MANUFACTURING";
      if (!order.stageDates.manufacturing) {
        order.stageDates.manufacturing = new Date();
      }
    }

    order.version = (order.version || 1) + 1;

    await runInTransaction(async (session) => {
      // If linked to Product catalog, record PRODUCTION StockMovement atomically in Godown
      if (item.productId) {
        await recordStockMovement({
          productId: item.productId,
          type: "PRODUCTION",
          qty: parsed.data.qty,
          byUserId: user.id,
          orderId: order._id,
          orderItemId: item._id?.toString(),
          note: `Production completed for Order ${order.quotationNo}: ${item.description}`,
          session,
        });
      }

      await order.save(session ? { session } : undefined);

      // Audit log
      await Activity.create(
        [
          {
            ownerId: order.ownerId,
            orderId: order._id,
            entity: "ORDER",
            action: "LOG_PRODUCTION",
            meta: {
              itemDescription: item.description,
              qty: parsed.data.qty,
              totalProduced: item.producedQty,
              orderProgress: progressPercent,
              overrideReason: parsed.data.overrideReason || undefined,
            },
            byUserId: new mongoose.Types.ObjectId(user.id),
            at: new Date(),
          },
        ],
        session ? { session } : undefined
      );
    });

    const responseBody = {
      ok: true,
      data: {
        order: {
          id: order._id.toString(),
          items: order.items,
          manufacturing: order.manufacturing,
          stage: order.stage,
          version: order.version,
        },
      },
    };

    if (idempotencyKey) {
      await saveIdempotentResponse(idempotencyKey, user.id, "LOG_PRODUCTION", 200, responseBody);
    }

    return NextResponse.json(responseBody);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Production logging failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Activity } from "@/models/Activity";
import { recordStockMovement } from "@/lib/stock";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import mongoose from "mongoose";
import { z } from "zod";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const productionLogSchema = z.object({
  itemIndex: z.number().int().min(0).optional(),
  orderItemId: z.string().optional(),
  qty: z.coerce.number().positive("Production quantity 0 se badi honi chahiye"),
  note: z.string().trim().optional(),
});

export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order nahi mila");
    }

    const body = await req.json();
    const parsed = productionLogSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.issues[0]?.message || "Invalid production log data");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order nahi mila ya aapke daayre me nahi hai");
    }

    if (order.status !== "OPEN") {
      return badRequestResponse(`Cancelled ya Lost order par production log nahi ho sakta (${order.status})`);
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
      return badRequestResponse("Order item select karna zaroori hai");
    }

    const item = order.items[targetIndex];
    const newProducedQty = (item.producedQty || 0) + parsed.data.qty;
    item.producedQty = Math.round(newProducedQty * 100) / 100;
    item.readyQty = Math.max(0, item.producedQty - (item.dispatchedQty || 0));

    // Update item status
    if (item.producedQty >= item.qty) {
      item.itemStatus = item.dispatchedQty && item.dispatchedQty >= item.qty ? "DISPATCHED" : "READY";
    } else {
      item.itemStatus = "IN_PRODUCTION";
    }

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

    // If linked to Product catalog, record PRODUCTION StockMovement in Godown!
    if (item.productId) {
      try {
        await recordStockMovement({
          productId: item.productId,
          type: "PRODUCTION",
          qty: parsed.data.qty,
          byUserId: user.id,
          orderId: order._id,
          orderItemId: item._id?.toString(),
          note: `Production completed for Order ${order.quotationNo}: ${item.description}`,
        });
      } catch (stockErr) {
        console.error("Failed to record production in godown stock:", stockErr);
      }
    }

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

    // If order was in ADVANCE stage and production has started, can advance to MANUFACTURING
    if (order.stage === "ADVANCE" && progressPercent > 0) {
      order.stage = "MANUFACTURING";
      if (!order.stageDates.manufacturing) {
        order.stageDates.manufacturing = new Date();
      }
    }

    await order.save();

    // Audit log
    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      entity: "ORDER",
      action: "LOG_PRODUCTION",
      meta: {
        itemDescription: item.description,
        qty: parsed.data.qty,
        totalProduced: item.producedQty,
        orderProgress: progressPercent,
      },
      byUserId: new mongoose.Types.ObjectId(user.id),
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: {
        order: {
          id: order._id.toString(),
          items: order.items,
          manufacturing: order.manufacturing,
          stage: order.stage,
        },
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Production logging failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

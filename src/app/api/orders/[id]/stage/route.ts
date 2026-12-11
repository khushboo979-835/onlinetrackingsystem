import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order, OrderStage } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Shipment } from "@/models/Shipment";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { validateStageTransition, recomputeOrderStageFromDelivery } from "@/lib/stages";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/orders/[id]/stage - Advance, reverse, or cancel order stage
export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    const body = await req.json();
    const { targetStage, status, cancelReason, reverseReason, overrideReason, manufacturing, shipping, delivery, version } = body;

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    // Optimistic Concurrency Check
    if (version !== undefined && order.version !== undefined) {
      if (order.version !== version) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "CONFLICT",
              message: "Order data was updated by another user. Please reload the page.",
            },
          },
          { status: 409 }
        );
      }
    }

    const fromStage = order.stage;

    // Handle Status Change (CANCELLED or LOST)
    if (status && (status === "CANCELLED" || status === "LOST")) {
      if (!cancelReason?.trim()) {
        return badRequestResponse("A reason is required to mark an order as cancelled or lost.");
      }

      order.status = status;
      order.cancelReason = cancelReason.trim();
      order.version = (order.version || 1) + 1;
      await order.save();

      await Activity.create({
        ownerId: order.ownerId,
        orderId: order._id,
        action: status === "CANCELLED" ? "ORDER_CANCELLED" : "ORDER_LOST",
        byUserId: new mongoose.Types.ObjectId(user.id),
        meta: { reason: cancelReason.trim(), previousStage: fromStage },
        at: new Date(),
      });

      return NextResponse.json({
        ok: true,
        data: {
          id: order._id.toString(),
          status: order.status,
          cancelReason: order.cancelReason,
          version: order.version,
        },
      });
    }

    // Re-open cancelled or lost order (Admin only)
    if (status === "OPEN" && order.status !== "OPEN") {
      if (user.role !== "admin") {
        return badRequestResponse("Only Admin can reopen a Cancelled or Lost order.");
      }

      order.status = "OPEN";
      order.cancelReason = undefined;
      order.version = (order.version || 1) + 1;
      await order.save();

      await Activity.create({
        ownerId: order.ownerId,
        orderId: order._id,
        action: "ORDER_REOPENED",
        byUserId: new mongoose.Types.ObjectId(user.id),
        at: new Date(),
      });

      return NextResponse.json({
        ok: true,
        data: { id: order._id.toString(), status: "OPEN", version: order.version },
      });
    }

    // Stage Progression / Regression
    if (!targetStage) {
      return badRequestResponse("Target stage is required");
    }

    // Optional field updates if submitted along with stage change
    if (manufacturing) {
      if (manufacturing.progressPercent !== undefined) {
        order.manufacturing.progressPercent = Math.min(100, Math.max(0, Number(manufacturing.progressPercent)));
      }
      if (manufacturing.startDate) order.manufacturing.startDate = new Date(manufacturing.startDate);
      if (manufacturing.readyDate) order.manufacturing.readyDate = new Date(manufacturing.readyDate);
      if (manufacturing.remarks) order.manufacturing.remarks = manufacturing.remarks;
    }

    if (shipping) {
      if (shipping.transporter) order.shipping.transporter = shipping.transporter;
      if (shipping.lrNumber) order.shipping.lrNumber = shipping.lrNumber;
      if (shipping.vehicleNo) order.shipping.vehicleNo = shipping.vehicleNo;
      if (shipping.dispatchDate) order.shipping.dispatchDate = new Date(shipping.dispatchDate);
      if (shipping.eta) order.shipping.eta = new Date(shipping.eta);
      if (shipping.freightPaidBy) order.shipping.freightPaidBy = shipping.freightPaidBy;
    }

    if (delivery) {
      if (delivery.deliveredDate) order.delivery.deliveredDate = new Date(delivery.deliveredDate);
      if (delivery.receivedBy) order.delivery.receivedBy = delivery.receivedBy;
      if (delivery.remarks) order.delivery.remarks = delivery.remarks;
    }

    const payments = await Payment.find({ orderId: order._id }).lean();

    // Validate using server-side stage rules
    const validation = validateStageTransition(
      targetStage as OrderStage,
      order,
      payments,
      user.role as "admin" | "staff",
      overrideReason || reverseReason
    );

    if (!validation.valid) {
      return badRequestResponse(validation.message || "Stage transition is not allowed.");
    }

    if (targetStage === "DELIVERED") {
      const shipments = await Shipment.find({ orderId: order._id }).select("status").lean();
      const computedStage = recomputeOrderStageFromDelivery(order.items, shipments, order.stage);
      const isFullyDelivered =
        shipments.length > 0 && computedStage === "DELIVERED";

      if (!isFullyDelivered && !(user.role === "admin" && overrideReason?.trim())) {
        return badRequestResponse(
          "Order can move to DELIVERED only when ALL items are dispatched and ALL shipments are marked DELIVERED (or Admin override with reason)."
        );
      }
    }

    // Apply stage change
    order.stage = targetStage as OrderStage;
    if (!order.stageDates) order.stageDates = {};
    const now = new Date();

    switch (targetStage) {
      case "ADVANCE":
        order.stageDates.advance = now;
        break;
      case "MANUFACTURING":
        order.stageDates.manufacturing = now;
        if (!order.manufacturing.startDate) order.manufacturing.startDate = now;
        break;
      case "SHIPPING":
        order.stageDates.shipping = now;
        if (!order.shipping.dispatchDate) order.shipping.dispatchDate = now;
        break;
      case "DELIVERED":
        order.stageDates.delivered = now;
        if (!order.delivery.deliveredDate) order.delivery.deliveredDate = now;
        break;
    }

    if (validation.suggestedFollowUpDays) {
      order.nextFollowUpDate = new Date(now.getTime() + validation.suggestedFollowUpDays * 24 * 60 * 60 * 1000);
    }

    order.version = (order.version || 1) + 1;
    await order.save();

    // Log Activity
    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      action: "STAGE_CHANGE",
      fromStage,
      toStage: targetStage,
      byUserId: new mongoose.Types.ObjectId(user.id),
      meta: {
        warning: validation.warning,
        reverseReason: reverseReason || undefined,
        isBackwardMove: user.role === "admin" && validation.warning?.includes("Admin override"),
      },
      at: now,
    });

    return NextResponse.json({
      ok: true,
      data: {
        id: order._id.toString(),
        stage: order.stage,
        stageDates: order.stageDates,
        warning: validation.warning,
        version: order.version,
      },
    });
  } catch (error) {
    console.error("Error updating stage:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to update stage" } },
      { status: 500 }
    );
  }
}

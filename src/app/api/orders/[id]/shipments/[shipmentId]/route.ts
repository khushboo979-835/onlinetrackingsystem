import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Shipment } from "@/models/Shipment";
import { Activity } from "@/models/Activity";
import { getOrInitializeSettings } from "@/models/Settings";
import { getNextInvoiceNo } from "@/lib/counters";
import { recomputeOrderStageFromDelivery } from "@/lib/stages";
import { runInTransaction } from "@/lib/dbTransaction";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import mongoose from "mongoose";
import { z } from "zod";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; shipmentId: string }>;
}

const patchShipmentSchema = z.object({
  status: z.enum(["DISPATCHED", "IN_TRANSIT", "DELIVERED"]).optional(),
  deliveredDate: z.string().optional(),
  receivedBy: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  issueInvoice: z.boolean().optional(),
});

// PATCH /api/orders/[id]/shipments/[shipmentId] - Update delivery status or issue per-shipment invoice
export async function PATCH(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id, shipmentId } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(shipmentId)) {
      return notFoundResponse("Record not found");
    }

    const body = await req.json();
    const parsed = patchShipmentSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.issues[0]?.message || "Invalid shipment update payload");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    const shipment = await Shipment.findOne({
      _id: new mongoose.Types.ObjectId(shipmentId),
      orderId: order._id,
      ...ownerScope(user),
    });

    if (!shipment) {
      return notFoundResponse("Shipment not found");
    }

    const now = new Date();

    let issuedShipmentInvoiceNo: string | undefined;
    if (parsed.data.issueInvoice && !shipment.invoiceNo) {
      const settings = await getOrInitializeSettings();
      issuedShipmentInvoiceNo = await getNextInvoiceNo(settings.invoicePrefix || "INV");
      shipment.invoiceNo = issuedShipmentInvoiceNo;
    }

    if (parsed.data.status) {
      shipment.status = parsed.data.status;
      if (parsed.data.status === "DELIVERED") {
        shipment.deliveredDate = parsed.data.deliveredDate
          ? new Date(parsed.data.deliveredDate)
          : shipment.deliveredDate || now;
      }
    }

    if (parsed.data.receivedBy !== undefined) {
      shipment.receivedBy = parsed.data.receivedBy;
    }

    if (parsed.data.notes !== undefined) {
      shipment.notes = parsed.data.notes;
    }

    await runInTransaction(async (session) => {
      await shipment.save(session ? { session } : undefined);

      // Derive order stage cleanly from all shipments + item dispatch progress
      const shipQuery = Shipment.find({ orderId: order._id }).select("status");
      if (session) shipQuery.session(session);
      const allShipments = await shipQuery.lean();

      const derivedStage = recomputeOrderStageFromDelivery(order.items, allShipments, order.stage);
      const stageChanged = derivedStage !== order.stage;

      if (stageChanged) {
        order.stage = derivedStage;
        if (derivedStage === "DELIVERED") {
          if (!order.stageDates.delivered) {
            order.stageDates.delivered = shipment.deliveredDate || now;
          }
          order.delivery = {
            deliveredDate: shipment.deliveredDate || now,
            receivedBy: shipment.receivedBy || order.delivery?.receivedBy,
            remarks: shipment.notes || order.delivery?.remarks,
          };
        }
        order.version = (order.version || 1) + 1;
        await order.save(session ? { session } : undefined);
      }

      if (issuedShipmentInvoiceNo) {
        await Activity.create(
          [
            {
              ownerId: order.ownerId,
              orderId: order._id,
              entity: "ORDER",
              action: "SHIPMENT_INVOICE_ISSUED",
              meta: {
                shipmentId: shipment._id.toString(),
                challanNo: shipment.challanNo,
                invoiceNo: issuedShipmentInvoiceNo,
              },
              byUserId: new mongoose.Types.ObjectId(user.id),
              at: now,
            },
          ],
          session ? { session } : undefined
        );
      }

      if (parsed.data.status) {
        await Activity.create(
          [
            {
              ownerId: order.ownerId,
              orderId: order._id,
              entity: "ORDER",
              action: parsed.data.status === "DELIVERED" ? "SHIPMENT_DELIVERED" : "SHIPMENT_STATUS_UPDATED",
              meta: {
                shipmentId: shipment._id.toString(),
                challanNo: shipment.challanNo,
                status: shipment.status,
                receivedBy: shipment.receivedBy,
                orderStageAfter: order.stage,
              },
              byUserId: new mongoose.Types.ObjectId(user.id),
              at: now,
            },
          ],
          session ? { session } : undefined
        );
      }
    });

    return NextResponse.json({
      ok: true,
      data: {
        shipment: {
          id: shipment._id.toString(),
          shipmentNo: shipment.shipmentNo,
          challanNo: shipment.challanNo,
          invoiceNo: shipment.invoiceNo,
          status: shipment.status,
          deliveredDate: shipment.deliveredDate,
          receivedBy: shipment.receivedBy,
          notes: shipment.notes,
        },
        orderStage: order.stage,
        version: order.version || 1,
      },
    });
  } catch (error) {
    console.error("Error updating shipment:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to update shipment" } },
      { status: 500 }
    );
  }
}

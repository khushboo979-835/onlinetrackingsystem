import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Shipment, IShipmentItem } from "@/models/Shipment";
import { Activity } from "@/models/Activity";
import { getNextChallanNo } from "@/lib/counters";
import { recordStockMovement, getProductsStockSummary } from "@/lib/stock";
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

const shipmentItemInputSchema = z.object({
  orderItemId: z.string().min(1, "Order item ID is required"),
  qty: z.coerce.number().positive("Quantity must be greater than 0"),
});

const createShipmentSchema = z.object({
  items: z.array(shipmentItemInputSchema).min(1, "Please select at least one item to dispatch"),
  transporter: z.string().min(2, "Transporter name is required").trim(),
  lrNumber: z.string().min(1, "LR / Bilty number is required").trim(),
  vehicleNo: z.string().trim().optional(),
  driverName: z.string().trim().optional(),
  driverPhone: z.string().trim().optional(),
  dispatchDate: z.string().optional(),
  eta: z.string().optional(),
  ewayBillNo: z.string().trim().optional(),
  freightAmount: z.coerce.number().min(0).default(0),
  freightPaidBy: z.enum(["PAID_BY_COMPANY", "TO_PAY_CUSTOMER"]).default("TO_PAY_CUSTOMER"),
  notes: z.string().trim().optional(),
  overrideReason: z.string().trim().optional(),
});

// GET /api/orders/[id]/shipments - List shipments for this order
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
      return notFoundResponse("Order not found or outside your access scope");
    }

    const shipments = await Shipment.find({
      orderId: order._id,
      ...ownerScope(user),
    })
      .sort({ dispatchDate: -1 })
      .lean();

    const formatted = shipments.map((s) => ({
      id: s._id.toString(),
      shipmentNo: s.shipmentNo,
      challanNo: s.challanNo,
      invoiceNo: s.invoiceNo,
      items: s.items,
      transporter: s.transporter,
      lrNumber: s.lrNumber,
      vehicleNo: s.vehicleNo,
      driverName: s.driverName,
      driverPhone: s.driverPhone,
      dispatchDate: s.dispatchDate,
      eta: s.eta,
      ewayBillNo: s.ewayBillNo,
      freightAmount: s.freightAmount,
      status: s.status,
      deliveredDate: s.deliveredDate,
      receivedBy: s.receivedBy,
      notes: s.notes,
      createdAt: s.createdAt,
    }));

    return NextResponse.json({
      ok: true,
      data: {
        shipments: formatted,
        count: formatted.length,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to fetch shipments";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

// POST /api/orders/[id]/shipments - Create a partial or full shipment
export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    const body = await req.json();
    const parsed = createShipmentSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.issues[0]?.message || "Invalid shipment data");
    }

    await connectDB();

    const idempotencyKey = extractIdempotencyKey(req);
    if (idempotencyKey) {
      const replay = await findIdempotentReplay(idempotencyKey, user.id, "CREATE_SHIPMENT");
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
      return badRequestResponse(`Cannot dispatch a Cancelled or Lost order (${order.status})`);
    }

    const adminOverride = user.role === "admin" && Boolean(parsed.data.overrideReason?.trim());

    // Process shipment items and validate stock + quantities BEFORE allocating challanNo
    const shipmentItems: IShipmentItem[] = [];
    const stockAdjustmentsNeeded: Array<{
      productId: mongoose.Types.ObjectId;
      shortfall: number;
      description: string;
    }> = [];
    const stockMovementsToRecord: Array<{
      productId: mongoose.Types.ObjectId;
      qty: number;
      description: string;
      orderItemId: string;
    }> = [];

    for (const inputItem of parsed.data.items) {
      const orderItem = order.items.find(
        (it) => it._id?.toString() === inputItem.orderItemId
      );

      if (!orderItem) {
        return badRequestResponse(`Order item ID ${inputItem.orderItemId} not found`);
      }

      const currentDispatched = orderItem.dispatchedQty || 0;
      const remainingToDispatch = Math.round((orderItem.qty - currentDispatched) * 100) / 100;

      if (inputItem.qty > remainingToDispatch + 0.001) {
        return badRequestResponse(
          `Only ${remainingToDispatch} ${orderItem.unit} remaining for '${orderItem.description}', but you are dispatching ${inputItem.qty}.`
        );
      }

      const updatedDispatched = Math.round((currentDispatched + inputItem.qty) * 100) / 100;

      // Enforce godown stock availability (for catalog-linked items) or producedQty (for custom items)
      if (orderItem.productId) {
        const prodId = new mongoose.Types.ObjectId(orderItem.productId);
        const stockSummary = await getProductsStockSummary({
          productIds: [prodId.toString()],
          activeOnly: false,
        });
        const onHand = stockSummary[0]?.onHand ?? 0;
        if (onHand < inputItem.qty - 0.001) {
          if (adminOverride) {
            stockAdjustmentsNeeded.push({
              productId: prodId,
              shortfall: Math.round((inputItem.qty - onHand) * 100) / 100,
              description: orderItem.description,
            });
          } else {
            return badRequestResponse(
              `Insufficient godown stock for '${orderItem.description}'. On hand: ${onHand} ${orderItem.unit}, requested: ${inputItem.qty} ${orderItem.unit}.`
            );
          }
        }
      } else if ((orderItem.producedQty || 0) < updatedDispatched - 0.001 && !adminOverride) {
        return badRequestResponse(
          `Only ${orderItem.producedQty || 0} ${orderItem.unit} produced for '${orderItem.description}'; record production before dispatching ${updatedDispatched} ${orderItem.unit}.`
        );
      }

      orderItem.dispatchedQty = updatedDispatched;
      orderItem.readyQty = Math.max(0, Math.round(((orderItem.producedQty || 0) - updatedDispatched) * 100) / 100);
      orderItem.itemStatus = deriveItemStatus(orderItem.qty, orderItem.producedQty || 0, updatedDispatched);

      shipmentItems.push({
        orderItemId: orderItem._id ? orderItem._id.toString() : inputItem.orderItemId,
        description: orderItem.description,
        size: orderItem.size,
        unit: orderItem.unit,
        qty: inputItem.qty,
      });

      if (orderItem.productId) {
        stockMovementsToRecord.push({
          productId: new mongoose.Types.ObjectId(orderItem.productId),
          qty: inputItem.qty,
          description: orderItem.description,
          orderItemId: orderItem._id ? orderItem._id.toString() : inputItem.orderItemId,
        });
      }
    }

    // Generate atomic sequential Delivery Challan number only after validation succeeds
    const challanNo = await getNextChallanNo("CH");

    const parsedDispatchDate = parsed.data.dispatchDate ? new Date(parsed.data.dispatchDate) : new Date();
    const parsedEta = parsed.data.eta ? new Date(parsed.data.eta) : undefined;

    const shipment = await runInTransaction(async (session) => {
      const createdShipment = new Shipment({
        ownerId: order.ownerId,
        orderId: order._id,
        shipmentNo: challanNo,
        challanNo,
        invoiceNo: order.invoiceNo,
        items: shipmentItems,
        transporter: parsed.data.transporter,
        lrNumber: parsed.data.lrNumber,
        vehicleNo: parsed.data.vehicleNo,
        driverName: parsed.data.driverName,
        driverPhone: parsed.data.driverPhone,
        dispatchDate: parsedDispatchDate,
        eta: parsedEta,
        ewayBillNo: parsed.data.ewayBillNo,
        freightAmount: parsed.data.freightAmount,
        status: "DISPATCHED",
        notes: parsed.data.notes,
      });

      await createdShipment.save(session ? { session } : undefined);

      // If Admin overrode insufficient godown stock with a written reason, log an ADJUSTMENT_IN first
      for (const adj of stockAdjustmentsNeeded) {
        await recordStockMovement({
          productId: adj.productId,
          type: "ADJUSTMENT_IN",
          qty: adj.shortfall,
          byUserId: user.id,
          orderId: order._id,
          shipmentId: createdShipment._id,
          reason: `Admin dispatch override: ${parsed.data.overrideReason?.trim()}`,
          note: `Auto-adjustment for dispatch of ${adj.description} (${challanNo})`,
          session,
        });
      }

      // Record DISPATCH stock movements in Godown
      for (const sm of stockMovementsToRecord) {
        await recordStockMovement({
          productId: sm.productId,
          type: "DISPATCH",
          qty: sm.qty,
          byUserId: user.id,
          orderId: order._id,
          orderItemId: sm.orderItemId,
          shipmentId: createdShipment._id,
          note: `Dispatched via Challan ${challanNo} (${parsed.data.transporter}, LR: ${parsed.data.lrNumber})`,
          session,
        });
      }

      // Update order.shipping summary
      order.shipping = {
        transporter: parsed.data.transporter,
        lrNumber: parsed.data.lrNumber,
        vehicleNo: parsed.data.vehicleNo,
        dispatchDate: parsedDispatchDate,
        eta: parsedEta,
        freightPaidBy: parsed.data.freightPaidBy,
      };

      // Moving to SHIPPING (never auto-Delivered until shipments are marked DELIVERED)
      if (order.stage === "QUOTATION" || order.stage === "ADVANCE" || order.stage === "MANUFACTURING") {
        order.stage = "SHIPPING";
        if (!order.stageDates.shipping) {
          order.stageDates.shipping = parsedDispatchDate;
        }
      }

      order.version = (order.version || 1) + 1;
      await order.save(session ? { session } : undefined);

      // Log Activity
      await Activity.create(
        [
          {
            ownerId: order.ownerId,
            orderId: order._id,
            entity: "ORDER",
            action: "CREATE_SHIPMENT",
            meta: {
              challanNo,
              shipmentId: createdShipment._id.toString(),
              transporter: parsed.data.transporter,
              lrNumber: parsed.data.lrNumber,
              itemCount: shipmentItems.length,
              overrideReason: parsed.data.overrideReason || undefined,
            },
            byUserId: new mongoose.Types.ObjectId(user.id),
            at: new Date(),
          },
        ],
        session ? { session } : undefined
      );

      return createdShipment;
    });

    const responseBody = {
      ok: true,
      data: {
        shipment: {
          id: shipment._id.toString(),
          challanNo: shipment.challanNo,
          transporter: shipment.transporter,
          lrNumber: shipment.lrNumber,
          dispatchDate: shipment.dispatchDate,
          status: shipment.status,
          items: shipment.items,
        },
        order: {
          id: order._id.toString(),
          stage: order.stage,
          items: order.items,
          version: order.version,
        },
      },
    };

    if (idempotencyKey) {
      await saveIdempotentResponse(idempotencyKey, user.id, "CREATE_SHIPMENT", 201, responseBody);
    }

    return NextResponse.json(responseBody, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create shipment";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

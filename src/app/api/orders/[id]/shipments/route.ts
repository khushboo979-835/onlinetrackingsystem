import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Shipment, IShipmentItem } from "@/models/Shipment";
import { Activity } from "@/models/Activity";
import { getNextChallanNo } from "@/lib/counters";
import { recordStockMovement } from "@/lib/stock";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import mongoose from "mongoose";
import { z } from "zod";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const shipmentItemInputSchema = z.object({
  orderItemId: z.string().min(1, "Order item ID zaroori hai"),
  qty: z.coerce.number().positive("Quantity 0 se badi honi chahiye"),
});

const createShipmentSchema = z.object({
  items: z.array(shipmentItemInputSchema).min(1, "Kam se kam ek item dispatch karein"),
  transporter: z.string().min(2, "Transporter ka naam zaroori hai").trim(),
  lrNumber: z.string().min(1, "LR / Bilty number zaroori hai").trim(),
  vehicleNo: z.string().trim().optional(),
  driverName: z.string().trim().optional(),
  driverPhone: z.string().trim().optional(),
  dispatchDate: z.string().optional(),
  eta: z.string().optional(),
  ewayBillNo: z.string().trim().optional(),
  freightAmount: z.coerce.number().min(0).default(0),
  freightPaidBy: z.enum(["PAID_BY_COMPANY", "TO_PAY_CUSTOMER"]).default("TO_PAY_CUSTOMER"),
  notes: z.string().trim().optional(),
});

// GET /api/orders/[id]/shipments - List shipments for this order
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
      return notFoundResponse("Order nahi mila ya aapke daayre me nahi hai");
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
      return notFoundResponse("Order nahi mila");
    }

    const body = await req.json();
    const parsed = createShipmentSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.issues[0]?.message || "Invalid shipment data");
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
      return badRequestResponse(`Cancelled ya Lost order par dispatch nahi ho sakta (${order.status})`);
    }

    // Generate atomic sequential Delivery Challan number: CH/<FY>/0001
    const challanNo = await getNextChallanNo("CH");

    // Process shipment items and validate against remaining undispatched quantities
    const shipmentItems: IShipmentItem[] = [];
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
        return badRequestResponse(`Order item ID ${inputItem.orderItemId} nahi mila`);
      }

      const currentDispatched = orderItem.dispatchedQty || 0;
      const remainingToDispatch = Math.round((orderItem.qty - currentDispatched) * 100) / 100;

      if (inputItem.qty > remainingToDispatch + 0.001) {
        return badRequestResponse(
          `Item '${orderItem.description}' par sirf ${remainingToDispatch} ${orderItem.unit} baaki hai, par aap ${inputItem.qty} dispatch kar rahe hain.`
        );
      }

      const updatedDispatched = Math.round((currentDispatched + inputItem.qty) * 100) / 100;
      orderItem.dispatchedQty = updatedDispatched;
      orderItem.readyQty = Math.max(0, (orderItem.producedQty || 0) - updatedDispatched);

      // Update item status
      if (orderItem.dispatchedQty >= orderItem.qty) {
        orderItem.itemStatus = "DISPATCHED";
      } else {
        orderItem.itemStatus = "PARTLY_DISPATCHED";
      }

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

    const parsedDispatchDate = parsed.data.dispatchDate ? new Date(parsed.data.dispatchDate) : new Date();
    const parsedEta = parsed.data.eta ? new Date(parsed.data.eta) : undefined;

    // Create the Shipment record
    const shipment = new Shipment({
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

    await shipment.save();

    // Record DISPATCH stock movements in Godown
    for (const sm of stockMovementsToRecord) {
      try {
        await recordStockMovement({
          productId: sm.productId,
          type: "DISPATCH",
          qty: sm.qty,
          byUserId: user.id,
          orderId: order._id,
          orderItemId: sm.orderItemId,
          shipmentId: shipment._id,
          note: `Dispatched via Challan ${challanNo} (${parsed.data.transporter}, LR: ${parsed.data.lrNumber})`,
        });
      } catch (stockErr: unknown) {
        const msg = stockErr instanceof Error ? stockErr.message : "Godown dispatch error";
        console.warn(`Stock reduction warning for ${sm.description}:`, msg);
      }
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

    // Auto-advance stage to SHIPPING if currently in MANUFACTURING or ADVANCE
    if (order.stage === "QUOTATION" || order.stage === "ADVANCE" || order.stage === "MANUFACTURING") {
      order.stage = "SHIPPING";
      if (!order.stageDates.shipping) {
        order.stageDates.shipping = parsedDispatchDate;
      }
    }

    await order.save();

    // Log Activity
    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      entity: "ORDER",
      action: "CREATE_SHIPMENT",
      meta: {
        challanNo,
        shipmentId: shipment._id.toString(),
        transporter: parsed.data.transporter,
        lrNumber: parsed.data.lrNumber,
        itemCount: shipmentItems.length,
      },
      byUserId: new mongoose.Types.ObjectId(user.id),
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: {
        shipment: {
          id: shipment._id.toString(),
          challanNo: shipment.challanNo,
          transporter: shipment.transporter,
          lrNumber: shipment.lrNumber,
          dispatchDate: shipment.dispatchDate,
          items: shipment.items,
        },
        order: {
          id: order._id.toString(),
          stage: order.stage,
          items: order.items,
        },
      },
    }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create shipment";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

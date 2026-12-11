import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Customer } from "@/models/Customer";
import { Payment } from "@/models/Payment";
import { Activity } from "@/models/Activity";
import { getOrInitializeSettings } from "@/models/Settings";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { updateOrderSchema } from "@/lib/validators/order";
import { calculateOrderTotals, getPaymentStatus } from "@/lib/totals";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/orders/[id] - Fetch single order with payments & derived paymentStatus
export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    await connectDB();

    // Data Wall: ownerScope ensures other staff receives 404
    const filter = {
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    };

    const order = await Order.findOne(filter)
      .populate("customerId", "name contactPerson phone whatsapp email address city state pincode gstin notes")
      .populate("ownerId", "name email")
      .lean();

    if (!order) {
      return notFoundResponse("Order not found");
    }

    // Fetch payments for this order
    const payments = await Payment.find({ orderId: order._id })
      .sort({ receivedDate: -1 })
      .lean();

    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balance = Math.max(0, order.grandTotal - totalPaid);
    const paymentStatus = getPaymentStatus(order.grandTotal, totalPaid);

    const cust = order.customerId as unknown as {
      _id: mongoose.Types.ObjectId;
      name: string;
      contactPerson?: string;
      phone: string;
      whatsapp?: string;
      email?: string;
      address?: string;
      city?: string;
      state?: string;
      pincode?: string;
      gstin?: string;
      notes?: string;
    } | null;

    const owner = order.ownerId as unknown as {
      _id: mongoose.Types.ObjectId;
      name: string;
      email: string;
    } | null;

    return NextResponse.json({
      ok: true,
      data: {
        id: order._id.toString(),
        quotationNo: order.quotationNo,
        invoiceNo: order.invoiceNo || null,
        invoiceDate: order.invoiceDate || null,
        invoiceLocked: order.invoiceLocked || false,
        quotationDate: order.quotationDate,
        validTill: order.validTill,
        customer: cust
          ? {
              id: cust._id.toString(),
              name: cust.name,
              contactPerson: cust.contactPerson || "",
              phone: cust.phone,
              whatsapp: cust.whatsapp || "",
              email: cust.email || "",
              address: cust.address || "",
              city: cust.city || "",
              state: cust.state || "",
              pincode: cust.pincode || "",
              gstin: cust.gstin || "",
              notes: cust.notes || "",
            }
          : null,
        owner: owner
          ? {
              id: owner._id.toString(),
              name: owner.name,
              email: owner.email,
            }
          : null,
        items: order.items,
        subtotal: order.subtotal,
        discountPercent: order.discountPercent,
        discountAmount: order.discountAmount,
        gstPercent: order.gstPercent,
        gstAmount: order.gstAmount,
        cgst: order.cgst || 0,
        sgst: order.sgst || 0,
        igst: order.igst || 0,
        freight: order.freight,
        roundOff: order.roundOff,
        grandTotal: order.grandTotal,
        totalPaid: Math.round(totalPaid * 100) / 100,
        balance: Math.round(balance * 100) / 100,
        paymentStatus,
        stage: order.stage,
        status: order.status,
        cancelReason: order.cancelReason,
        stageDates: order.stageDates,
        manufacturing: order.manufacturing,
        shipping: order.shipping,
        delivery: order.delivery,
        nextFollowUpDate: order.nextFollowUpDate,
        publicToken: order.publicToken,
        publicEnabled: order.publicEnabled,
        terms: order.terms,
        notes: order.notes,
        advanceRequiredPercent: order.advanceRequiredPercent,
        version: order.version || 1,
        payments: payments.map((p) => ({
          id: p._id.toString(),
          type: p.type,
          amount: p.amount,
          mode: p.mode,
          referenceNo: p.referenceNo || "",
          receivedDate: p.receivedDate,
          note: p.note || "",
        })),
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      },
    });
  } catch (error) {
    console.error("Error fetching order:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to load order" } },
      { status: 500 }
    );
  }
}

// PATCH /api/orders/[id] - Update order items, terms, or general details with optimistic locking
export async function PATCH(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    const body = await req.json();
    const parsed = updateOrderSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid update data");
    }

    await connectDB();

    const filter = {
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    };

    const order = await Order.findOne(filter);
    if (!order) {
      return notFoundResponse("Order not found");
    }

    // Optimistic Concurrency Check
    if (body.version !== undefined && order.version !== undefined) {
      if (order.version !== body.version) {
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

    const data = parsed.data;

    // Rule: Issued invoices are locked; only Admin can edit with written reason
    const isModifyingFinancials = Boolean(
      data.items ||
        data.discountPercent !== undefined ||
        data.gstPercent !== undefined ||
        data.freight !== undefined
    );

    if (order.invoiceLocked && isModifyingFinancials) {
      if (user.role !== "admin") {
        return badRequestResponse(
          "Issued invoice is locked. Only Admin can edit an issued invoice with a reason."
        );
      }
      if (!body.editReason || !String(body.editReason).trim()) {
        return badRequestResponse("A written edit reason is required to modify a locked invoice.");
      }
    }

    // Rule: Allow editing items only while stage is QUOTATION (after that, only admin with reason, and log it)
    if (data.items) {
      if (order.stage !== "QUOTATION" && user.role !== "admin") {
        return badRequestResponse("After the 'QUOTATION' stage, only Admin can edit items.");
      }
    }

    const previousGrandTotal = order.grandTotal;

    // If items, discount, GST, or freight changed, recalculate totals server-side with Settings & Customer state
    if (isModifyingFinancials) {
      const [settings, customer] = await Promise.all([
        getOrInitializeSettings(),
        Customer.findById(order.customerId).select("state").lean(),
      ]);

      const itemsToCalculate = data.items || order.items;
      const discountToUse = data.discountPercent !== undefined ? data.discountPercent : order.discountPercent;
      const gstToUse = data.gstPercent !== undefined ? data.gstPercent : order.gstPercent;
      const freightToUse = data.freight !== undefined ? data.freight : order.freight;

      const totals = calculateOrderTotals(
        itemsToCalculate,
        discountToUse,
        gstToUse,
        freightToUse,
        settings.state,
        customer?.state,
        settings.freightGstMode
      );

      order.items = totals.items.map((it) => ({
        ...it,
        productId: it.productId ? new mongoose.Types.ObjectId(it.productId) : undefined,
      })) as unknown as typeof order.items;
      order.subtotal = totals.subtotal;
      order.discountPercent = totals.discountPercent;
      order.discountAmount = totals.discountAmount;
      order.gstPercent = totals.gstPercent;
      order.gstAmount = totals.gstAmount;
      order.cgst = totals.cgst;
      order.sgst = totals.sgst;
      order.igst = totals.igst;
      order.freight = totals.freight;
      order.roundOff = totals.roundOff;
      order.grandTotal = totals.grandTotal;

      // Audit log if items modified after QUOTATION or if locked invoice edited by Admin
      if ((order.stage !== "QUOTATION" && user.role === "admin" && data.items) || order.invoiceLocked) {
        await Activity.create({
          ownerId: order.ownerId,
          orderId: order._id,
          action: order.invoiceLocked ? "INVOICE_EDITED_BY_ADMIN" : "ITEMS_EDITED_BY_ADMIN",
          fromStage: order.stage,
          toStage: order.stage,
          byUserId: new mongoose.Types.ObjectId(user.id),
          meta: {
            reason: body.editReason || "Admin item adjustments",
            invoiceNo: order.invoiceNo || undefined,
            stage: order.stage,
            previousGrandTotal,
            newGrandTotal: order.grandTotal,
            itemsCount: order.items.length,
          },
          at: new Date(),
        });
      }
    }

    if (data.validTill) order.validTill = new Date(data.validTill);
    if (data.terms !== undefined) order.terms = data.terms;
    if (data.notes !== undefined) order.notes = data.notes;
    if (data.advanceRequiredPercent !== undefined) order.advanceRequiredPercent = data.advanceRequiredPercent;

    if (data.manufacturing) {
      if (data.manufacturing.progressPercent !== undefined) {
        order.manufacturing.progressPercent = data.manufacturing.progressPercent;
      }
      if (data.manufacturing.startDate) order.manufacturing.startDate = new Date(data.manufacturing.startDate);
      if (data.manufacturing.readyDate) order.manufacturing.readyDate = new Date(data.manufacturing.readyDate);
      if (data.manufacturing.remarks !== undefined) order.manufacturing.remarks = data.manufacturing.remarks;
    }

    if (data.shipping) {
      if (data.shipping.transporter !== undefined) order.shipping.transporter = data.shipping.transporter;
      if (data.shipping.lrNumber !== undefined) order.shipping.lrNumber = data.shipping.lrNumber;
      if (data.shipping.vehicleNo !== undefined) order.shipping.vehicleNo = data.shipping.vehicleNo;
      if (data.shipping.dispatchDate) order.shipping.dispatchDate = new Date(data.shipping.dispatchDate);
      if (data.shipping.eta) order.shipping.eta = new Date(data.shipping.eta);
      if (data.shipping.freightPaidBy !== undefined) order.shipping.freightPaidBy = data.shipping.freightPaidBy;
    }

    if (data.delivery) {
      if (data.delivery.deliveredDate) order.delivery.deliveredDate = new Date(data.delivery.deliveredDate);
      if (data.delivery.receivedBy !== undefined) order.delivery.receivedBy = data.delivery.receivedBy;
      if (data.delivery.remarks !== undefined) order.delivery.remarks = data.delivery.remarks;
    }

    // Admin can reassign order owner
    if (user.role === "admin" && data.ownerId && mongoose.Types.ObjectId.isValid(data.ownerId)) {
      order.ownerId = new mongoose.Types.ObjectId(data.ownerId);
    }

    // Increment version on update
    order.version = (order.version || 1) + 1;
    await order.save();

    return NextResponse.json({
      ok: true,
      data: {
        id: order._id.toString(),
        quotationNo: order.quotationNo,
        grandTotal: order.grandTotal,
        version: order.version,
        updatedAt: order.updatedAt,
      },
    });
  } catch (error) {
    console.error("Error updating order:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to update order" } },
      { status: 500 }
    );
  }
}

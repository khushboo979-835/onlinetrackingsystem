import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Customer } from "@/models/Customer";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Attachment } from "@/models/Attachment";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { updateCustomerSchema } from "@/lib/validators/customer";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/customers/[id] - Party 360: details, money summary, orders, item aggregates, ledger, files
export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Customer not found");
    }

    await connectDB();

    // Data Wall: ownerScope ensures other staff receives 404
    const filter = {
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    };

    const customer = await Customer.findOne(filter).populate("ownerId", "name email role").lean();
    if (!customer) {
      return notFoundResponse("Customer not found");
    }

    // Fetch all non-cancelled orders for this party within user scope
    const orderFilter: Record<string, unknown> = {
      customerId: customer._id,
      ...ownerScope(user),
    };

    const orders = await Order.find(orderFilter)
      .sort({ quotationDate: -1 })
      .lean();

    const orderIds = orders.map((o) => o._id);

    // Fetch all payments for these orders
    const payments = await Payment.find({ orderId: { $in: orderIds } })
      .sort({ receivedDate: 1 })
      .lean();

    // Calculate per-order paid amounts
    const paidByOrder = new Map<string, number>();
    payments.forEach((p) => {
      const oid = p.orderId.toString();
      paidByOrder.set(oid, (paidByOrder.get(oid) || 0) + p.amount);
    });

    // Money Summary Calculations
    let totalBusiness = 0;
    let totalPaid = 0;
    let oldestDueTimestamp: number | null = null;
    const now = Date.now();

    const formattedOrders = orders.map((o) => {
      const orderPaid = paidByOrder.get(o._id.toString()) || 0;
      const balance = Math.max(0, o.grandTotal - orderPaid);

      if (o.status !== "CANCELLED" && o.status !== "LOST") {
        totalBusiness += o.grandTotal;
        totalPaid += orderPaid;

        if (balance > 0) {
          const qTime = new Date(o.quotationDate).getTime();
          if (oldestDueTimestamp === null || qTime < oldestDueTimestamp) {
            oldestDueTimestamp = qTime;
          }
        }
      }

      return {
        id: o._id.toString(),
        quotationNo: o.quotationNo,
        quotationDate: o.quotationDate,
        validTill: o.validTill,
        stage: o.stage,
        status: o.status,
        grandTotal: o.grandTotal,
        paid: orderPaid,
        balance,
        itemCount: o.items?.length || 0,
        items: o.items || [],
      };
    });

    const outstandingBalance = Math.max(0, totalBusiness - totalPaid);
    const oldestDueDays = oldestDueTimestamp !== null
      ? Math.max(0, Math.floor((now - oldestDueTimestamp) / (1000 * 60 * 60 * 24)))
      : 0;

    // Items Summary Aggregation (ordered / produced / dispatched)
    const itemMap = new Map<
      string,
      {
        description: string;
        size: string;
        unit: string;
        orderedQty: number;
        producedQty: number;
        dispatchedQty: number;
      }
    >();
    orders.forEach((o) => {
      if (o.status === "CANCELLED" || o.status === "LOST") return;
      o.items?.forEach((it) => {
        const key = `${it.description.trim()}__${it.size?.trim() || ""}__${it.unit || "NOS"}`;
        const existing = itemMap.get(key);
        const produced = it.producedQty || 0;
        const dispatched = it.dispatchedQty || 0;
        if (existing) {
          existing.orderedQty += it.qty;
          existing.producedQty += produced;
          existing.dispatchedQty += dispatched;
        } else {
          itemMap.set(key, {
            description: it.description,
            size: it.size || "",
            unit: it.unit || "NOS",
            orderedQty: it.qty,
            producedQty: produced,
            dispatchedQty: dispatched,
          });
        }
      });
    });

    const itemsSummary = Array.from(itemMap.values());

    // Payment Ledger Construction (Sorted Chronologically)
    interface LedgerRow {
      date: Date;
      type: "ORDER_DEBIT" | "PAYMENT_CREDIT";
      reference: string;
      description: string;
      debit: number;
      credit: number;
      runningBalance?: number;
    }

    const ledgerRows: LedgerRow[] = [];

    // Add Order debits
    orders.forEach((o) => {
      if (o.status === "CANCELLED" || o.status === "LOST") return;
      ledgerRows.push({
        date: new Date(o.quotationDate),
        type: "ORDER_DEBIT",
        reference: o.quotationNo,
        description: `Order Booked (${o.stage})`,
        debit: o.grandTotal,
        credit: 0,
      });
    });

    // Add Payment credits
    payments.forEach((p) => {
      const relatedOrder = orders.find((o) => o._id.toString() === p.orderId.toString());
      ledgerRows.push({
        date: new Date(p.receivedDate),
        type: "PAYMENT_CREDIT",
        reference: p.referenceNo || p.mode,
        description: `Payment Received [${p.mode}] for ${relatedOrder?.quotationNo || "Order"}`,
        debit: 0,
        credit: p.amount,
      });
    });

    // Sort ledger by date ascending
    ledgerRows.sort((a, b) => a.date.getTime() - b.date.getTime());

    // Calculate running balance
    let running = 0;
    ledgerRows.forEach((row) => {
      running += row.debit - row.credit;
      row.runningBalance = Math.round(running * 100) / 100;
    });

    // Fetch Files Gallery
    const files = await Attachment.find({ orderId: { $in: orderIds } })
      .sort({ createdAt: -1 })
      .lean();

    const formattedFiles = files.map((f) => ({
      id: f._id.toString(),
      url: f.url,
      stage: f.stage,
      kind: f.kind,
      caption: f.caption || "",
      visibleToCustomer: f.visibleToCustomer,
      createdAt: f.createdAt,
    }));

    return NextResponse.json({
      ok: true,
      data: {
        customer: {
          id: customer._id.toString(),
          name: customer.name,
          contactPerson: customer.contactPerson || "",
          phone: customer.phone,
          whatsapp: customer.whatsapp || "",
          email: customer.email || "",
          address: customer.address || "",
          city: customer.city || "",
          state: customer.state || "",
          pincode: customer.pincode || "",
          gstin: customer.gstin || "",
          notes: customer.notes || "",
          owner: customer.ownerId
            ? {
                id: (customer.ownerId as unknown as { _id: mongoose.Types.ObjectId })._id.toString(),
                name: (customer.ownerId as unknown as { name: string }).name,
                email: (customer.ownerId as unknown as { email: string }).email,
              }
            : null,
          createdAt: customer.createdAt,
          updatedAt: customer.updatedAt,
        },
        moneySummary: {
          totalBusiness: Math.round(totalBusiness * 100) / 100,
          totalPaid: Math.round(totalPaid * 100) / 100,
          outstandingBalance: Math.round(outstandingBalance * 100) / 100,
          oldestDueDays,
        },
        orders: formattedOrders,
        itemsSummary,
        ledger: ledgerRows,
        files: formattedFiles,
      },
    });
  } catch (error) {
    console.error("Error fetching Party 360 customer:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to fetch party 360 data" } },
      { status: 500 }
    );
  }
}

// PATCH /api/customers/[id] - Update party details
export async function PATCH(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Customer not found");
    }

    const body = await req.json();
    const parsed = updateCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid input");
    }

    await connectDB();

    const filter = {
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    };

    const customer = await Customer.findOne(filter);
    if (!customer) {
      return notFoundResponse("Customer not found");
    }

    const data = parsed.data;
    if (data.name !== undefined) customer.name = data.name.trim();
    if (data.contactPerson !== undefined) customer.contactPerson = data.contactPerson.trim();
    if (data.phone !== undefined) {
      if (data.phone !== customer.phone) {
        const duplicate = await Customer.findOne({
          _id: { $ne: customer._id },
          ownerId: customer.ownerId,
          phone: data.phone,
        });
        if (duplicate) {
          return badRequestResponse(`'${duplicate.name}' is already registered with this phone number.`);
        }
        customer.phone = data.phone;
      }
    }
    if (data.whatsapp !== undefined) customer.whatsapp = data.whatsapp;
    if (data.email !== undefined) customer.email = data.email || undefined;
    if (data.address !== undefined) customer.address = data.address;
    if (data.city !== undefined) customer.city = data.city;
    if (data.state !== undefined) customer.state = data.state;
    if (data.pincode !== undefined) customer.pincode = data.pincode;
    if (data.gstin !== undefined) customer.gstin = data.gstin;
    if (data.notes !== undefined) customer.notes = data.notes;

    if (user.role === "admin" && data.ownerId && mongoose.Types.ObjectId.isValid(data.ownerId)) {
      customer.ownerId = new mongoose.Types.ObjectId(data.ownerId);
    }

    await customer.save();

    return NextResponse.json({
      ok: true,
      data: {
        id: customer._id.toString(),
        name: customer.name,
        phone: customer.phone,
        updatedAt: customer.updatedAt,
      },
    });
  } catch (error) {
    console.error("Error updating customer:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to update customer" } },
      { status: 500 }
    );
  }
}

// DELETE /api/customers/[id] - Delete customer
export async function DELETE(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Customer not found");
    }

    await connectDB();

    const filter = {
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    };

    const customer = await Customer.findOne(filter);
    if (!customer) {
      return notFoundResponse("Customer not found");
    }

    const orderCount = await Order.countDocuments({ customerId: customer._id });
    if (orderCount > 0) {
      return badRequestResponse(`This party has ${orderCount} recorded order(s) and cannot be deleted.`);
    }

    await Customer.deleteOne({ _id: customer._id });

    return NextResponse.json({
      ok: true,
      data: { message: "Party removed successfully" },
    });
  } catch (error) {
    console.error("Error deleting customer:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to delete customer" } },
      { status: 500 }
    );
  }
}

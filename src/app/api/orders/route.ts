import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Customer } from "@/models/Customer";
import { Payment } from "@/models/Payment";
import { Attachment } from "@/models/Attachment";
import { Activity } from "@/models/Activity";
import { getOrInitializeSettings } from "@/models/Settings";
import { getSessionUser, unauthorizedResponse, badRequestResponse, notFoundResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { createOrderSchema } from "@/lib/validators/order";
import { calculateOrderTotals, getPaymentStatus } from "@/lib/totals";
import { getNextQuotationNo } from "@/lib/counters";
import { extractIdempotencyKey, findIdempotentReplay, saveIdempotentResponse } from "@/lib/idempotency";
import crypto from "crypto";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

// GET /api/orders - List orders with filters, search, pagination, and data wall
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { searchParams } = req.nextUrl;
    const stage = searchParams.get("stage")?.trim();
    const status = searchParams.get("status")?.trim() || "OPEN";
    const customerId = searchParams.get("customerId")?.trim();
    const filterOwnerId = searchParams.get("ownerId")?.trim();
    const search = searchParams.get("search")?.trim();
    const fromDate = searchParams.get("fromDate")?.trim();
    const toDate = searchParams.get("toDate")?.trim();
    const paymentStatusFilter = searchParams.get("paymentStatus")?.trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
    const skip = (page - 1) * limit;

    await connectDB();

    // Data Wall: ownerScope guarantees staff strictly see only their own orders
    const baseFilter: Record<string, unknown> = {
      ...ownerScope(user),
    };

    if (stage && stage !== "ALL") {
      baseFilter.stage = stage;
    }

    if (status && status !== "ALL") {
      baseFilter.status = status;
    }

    if (customerId && mongoose.Types.ObjectId.isValid(customerId)) {
      baseFilter.customerId = new mongoose.Types.ObjectId(customerId);
    }

    if (user.role === "admin" && filterOwnerId && mongoose.Types.ObjectId.isValid(filterOwnerId)) {
      baseFilter.ownerId = new mongoose.Types.ObjectId(filterOwnerId);
    }

    if (fromDate || toDate) {
      const dateRange: Record<string, Date> = {};
      if (fromDate) dateRange.$gte = new Date(fromDate);
      if (toDate) dateRange.$lte = new Date(`${toDate}T23:59:59.999Z`);
      baseFilter.quotationDate = dateRange;
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(escaped, "i");
      const matchingCustomers = await Customer.find(
        {
          ...ownerScope(user),
          name: searchRegex,
        },
        "_id"
      ).lean();

      const customerIds = matchingCustomers.map((c) => c._id);

      baseFilter.$or = [
        { quotationNo: searchRegex },
        { invoiceNo: searchRegex },
        { customerId: { $in: customerIds } },
      ];
    }

    const fetchAllForPaymentFilter = Boolean(paymentStatusFilter && paymentStatusFilter !== "ALL");

    const [orders, totalBeforePayFilter] = await Promise.all([
      fetchAllForPaymentFilter
        ? Order.find(baseFilter)
            .populate("customerId", "name phone city state gstin")
            .populate("ownerId", "name email")
            .sort({ updatedAt: -1 })
            .lean()
        : Order.find(baseFilter)
            .populate("customerId", "name phone city state gstin")
            .populate("ownerId", "name email")
            .sort({ updatedAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean(),
      Order.countDocuments(baseFilter),
    ]);

    const orderIds = orders.map((o) => o._id);
    const paymentsAgg = orderIds.length
      ? await Payment.aggregate([
          { $match: { orderId: { $in: orderIds } } },
          { $group: { _id: "$orderId", totalPaid: { $sum: "$amount" } } },
        ])
      : [];
    const paymentMap = new Map(paymentsAgg.map((p) => [p._id.toString(), p.totalPaid as number]));

    const formattedAll = orders.map((o) => {
      const cust = o.customerId as unknown as { _id: mongoose.Types.ObjectId; name: string; phone: string; city?: string; state?: string } | null;
      const owner = o.ownerId as unknown as { _id: mongoose.Types.ObjectId; name: string; email: string } | null;
      const totalPaid = Math.round((paymentMap.get(o._id.toString()) || 0) * 100) / 100;
      const balance = Math.round(Math.max(0, o.grandTotal - totalPaid) * 100) / 100;
      const paymentStatus = getPaymentStatus(o.grandTotal, totalPaid);

      // Calculate days in current stage
      const stageDate = o.stageDates?.[o.stage.toLowerCase() as keyof typeof o.stageDates] || o.updatedAt;
      const ageDays = Math.floor(
        (Date.now() - new Date(stageDate).getTime()) / (1000 * 60 * 60 * 24)
      );

      return {
        id: o._id.toString(),
        quotationNo: o.quotationNo,
        invoiceNo: o.invoiceNo || null,
        quotationDate: o.quotationDate,
        validTill: o.validTill,
        customer: cust
          ? {
              id: cust._id.toString(),
              name: cust.name,
              phone: cust.phone,
              city: cust.city || "",
              state: cust.state || "",
            }
          : null,
        owner: owner
          ? {
              id: owner._id.toString(),
              name: owner.name,
              email: owner.email,
            }
          : null,
        subtotal: o.subtotal,
        discountPercent: o.discountPercent,
        discountAmount: o.discountAmount,
        gstPercent: o.gstPercent,
        gstAmount: o.gstAmount,
        cgst: o.cgst || 0,
        sgst: o.sgst || 0,
        igst: o.igst || 0,
        freight: o.freight,
        roundOff: o.roundOff,
        grandTotal: o.grandTotal,
        totalPaid,
        balance,
        paymentStatus,
        stage: o.stage,
        status: o.status,
        itemCount: o.items?.length || 0,
        nextFollowUpDate: o.nextFollowUpDate,
        ageDays,
        publicToken: o.publicToken,
        version: o.version || 1,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      };
    });

    const filteredOrders = fetchAllForPaymentFilter
      ? formattedAll.filter((o) => o.paymentStatus === paymentStatusFilter)
      : formattedAll;

    const total = fetchAllForPaymentFilter ? filteredOrders.length : totalBeforePayFilter;
    const formatted = fetchAllForPaymentFilter
      ? filteredOrders.slice(skip, skip + limit)
      : filteredOrders;

    return NextResponse.json({
      ok: true,
      data: {
        orders: formatted,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error("Error listing orders:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to load orders" } },
      { status: 500 }
    );
  }
}

// POST /api/orders - Create new quotation/order
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const body = await req.json();
    const idemKey = extractIdempotencyKey(req, body?.idempotencyKey);
    await connectDB();

    const replay = await findIdempotentReplay(idemKey, user.id, "CREATE_ORDER");
    if (replay) return replay;

    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid order data");
    }

    const {
      customerId,
      quotationDate,
      validTill,
      items,
      discountPercent,
      gstPercent,
      freight,
      terms,
      notes,
      ownerId: requestedOwnerId,
      advanceRequiredPercent,
      scanSource,
      partyDocument,
    } = parsed.data;

    const settings = await getOrInitializeSettings();

    // Verify Customer exists and belongs to current user's data-wall
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      return badRequestResponse("Invalid customer ID");
    }

    const customer = await Customer.findOne({
      _id: new mongoose.Types.ObjectId(customerId),
      ...ownerScope(user),
    });

    if (!customer) {
      return notFoundResponse("Customer not found or outside your access scope");
    }

    // Owner ID is taken from session; admin can optionally assign
    let targetOwnerId = user.id;
    if (user.role === "admin" && requestedOwnerId && mongoose.Types.ObjectId.isValid(requestedOwnerId)) {
      targetOwnerId = requestedOwnerId;
    }

    // Recompute totals authoritatively on server with state-based GST split
    const totals = calculateOrderTotals(
      items,
      discountPercent,
      gstPercent,
      freight,
      settings.state,
      customer.state,
      settings.freightGstMode
    );

    // Generate atomic sequential quotation number using settings prefix
    const quotationNo = await getNextQuotationNo(settings.quotationPrefix || "QT");

    // Generate 32-character random crypto token for public tracking link
    const publicToken = crypto.randomBytes(32).toString("hex");

    const parsedQuotationDate = quotationDate ? new Date(quotationDate) : new Date();
    const parsedValidTill = validTill
      ? new Date(validTill)
      : new Date(parsedQuotationDate.getTime() + 15 * 24 * 60 * 60 * 1000);

    const defaultTerms =
      settings.quotationTerms ||
      "1. Payment: 50% advance along with confirmed order.\n2. GST 18% extra as applicable.\n3. Freight extra at actuals.\n4. Delivery within 7-10 working days.";

    const newOrder = await Order.create({
      ownerId: new mongoose.Types.ObjectId(targetOwnerId),
      customerId: customer._id,
      quotationNo,
      quotationDate: parsedQuotationDate,
      validTill: parsedValidTill,
      items: totals.items,
      subtotal: totals.subtotal,
      discountPercent: totals.discountPercent,
      discountAmount: totals.discountAmount,
      gstPercent: totals.gstPercent,
      gstAmount: totals.gstAmount,
      cgst: totals.cgst,
      sgst: totals.sgst,
      igst: totals.igst,
      freight: totals.freight,
      roundOff: totals.roundOff,
      grandTotal: totals.grandTotal,
      stage: "QUOTATION",
      status: "OPEN",
      version: 1,
      stageDates: {
        quotation: parsedQuotationDate,
      },
      nextFollowUpDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000), // Suggest follow-up in 2 days
      publicToken,
      publicEnabled: true,
      terms: terms || defaultTerms,
      notes,
      advanceRequiredPercent: advanceRequiredPercent || settings.advanceRequiredPercent || 50,
      ...(scanSource
        ? {
            scanSource: {
              documentNo: scanSource.documentNo,
              scannedAt: scanSource.scannedAt ? new Date(scanSource.scannedAt) : new Date(),
              byUserId: new mongoose.Types.ObjectId(user.id),
            },
          }
        : {}),
    });

    if (partyDocument) {
      await Attachment.create({
        ownerId: new mongoose.Types.ObjectId(targetOwnerId),
        orderId: newOrder._id,
        stage: "QUOTATION",
        kind: "PARTY_DOCUMENT",
        url: partyDocument.url,
        publicId: partyDocument.publicId,
        resourceType: partyDocument.resourceType || "image",
        caption: partyDocument.caption || scanSource?.documentNo || "Scanned Party PO / Quotation",
        visibleToCustomer: false,
        uploadedBy: new mongoose.Types.ObjectId(user.id),
      });
    }

    // Write Activity Log
    await Activity.create({
      ownerId: new mongoose.Types.ObjectId(targetOwnerId),
      orderId: newOrder._id,
      entity: "ORDER",
      action: "CREATE_QUOTATION",
      to: {
        quotationNo: newOrder.quotationNo,
        party: customer.name,
        grandTotal: newOrder.grandTotal,
      },
      byUserId: user.id,
      at: new Date(),
    });

    const responsePayload = {
      ok: true,
      data: {
        id: newOrder._id.toString(),
        quotationNo: newOrder.quotationNo,
        grandTotal: newOrder.grandTotal,
      },
    };

    await saveIdempotentResponse(idemKey, user.id, "CREATE_ORDER", 200, responsePayload);

    return NextResponse.json(responsePayload);
  } catch (error) {
    console.error("Error creating order:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to save quotation" } },
      { status: 500 }
    );
  }
}

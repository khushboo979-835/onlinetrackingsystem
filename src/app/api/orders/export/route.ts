import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Customer } from "@/models/Customer";
import { Payment } from "@/models/Payment";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { formatDateIST, getPaymentStatus } from "@/lib/totals";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

function escapeCsv(val: unknown): string {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

// GET /api/orders/export - Export filtered orders to CSV
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { searchParams } = req.nextUrl;
    const stage = searchParams.get("stage")?.trim();
    const status = searchParams.get("status")?.trim();
    const search = searchParams.get("search")?.trim();
    const filterOwnerId = searchParams.get("ownerId")?.trim();
    const fromDate = searchParams.get("fromDate")?.trim();
    const toDate = searchParams.get("toDate")?.trim();
    const paymentStatusFilter = searchParams.get("paymentStatus")?.trim();

    await connectDB();

    const filter: Record<string, unknown> = {
      ...ownerScope(user),
    };

    if (stage && stage !== "ALL") filter.stage = stage;
    if (status && status !== "ALL") filter.status = status;

    if (user.role === "admin" && filterOwnerId && mongoose.Types.ObjectId.isValid(filterOwnerId)) {
      filter.ownerId = new mongoose.Types.ObjectId(filterOwnerId);
    }

    if (fromDate || toDate) {
      const dateRange: Record<string, Date> = {};
      if (fromDate) dateRange.$gte = new Date(fromDate);
      if (toDate) dateRange.$lte = new Date(`${toDate}T23:59:59.999Z`);
      filter.quotationDate = dateRange;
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
      filter.$or = [
        { quotationNo: searchRegex },
        { invoiceNo: searchRegex },
        { customerId: { $in: customerIds } },
      ];
    }

    const orders = await Order.find(filter)
      .populate("customerId", "name phone city state gstin")
      .populate("ownerId", "name")
      .sort({ createdAt: -1 })
      .lean();

    const orderIds = orders.map((o) => o._id);

    const paymentsAgg = orderIds.length
      ? await Payment.aggregate([
          { $match: { orderId: { $in: orderIds } } },
          { $group: { _id: "$orderId", totalPaid: { $sum: "$amount" } } },
        ])
      : [];

    const paymentMap = new Map(paymentsAgg.map((p) => [p._id.toString(), p.totalPaid as number]));

    const headers = [
      "Quotation No",
      "Invoice No",
      "Date",
      "Party Name",
      "Phone",
      "City",
      "State",
      "GSTIN",
      "Stage",
      "Status",
      "Payment Status",
      "Subtotal",
      "Discount",
      "GST Amount",
      "Freight",
      "Grand Total",
      "Paid",
      "Balance",
      "Next Follow-up",
      "Staff Owner",
    ];

    const rows = orders
      .filter((o) => {
        if (!paymentStatusFilter || paymentStatusFilter === "ALL") return true;
        const paid = paymentMap.get(o._id.toString()) || 0;
        return getPaymentStatus(o.grandTotal, paid) === paymentStatusFilter;
      })
      .map((o) => {
        const cust = o.customerId as unknown as {
          name: string;
          phone: string;
          city?: string;
          state?: string;
          gstin?: string;
        } | null;

        const owner = o.ownerId as unknown as { name: string } | null;
        const paid = paymentMap.get(o._id.toString()) || 0;
        const balance = Math.max(0, o.grandTotal - paid);
        const payStatus = getPaymentStatus(o.grandTotal, paid);

        return [
          escapeCsv(o.quotationNo),
          escapeCsv(o.invoiceNo || ""),
          escapeCsv(formatDateIST(o.quotationDate)),
          escapeCsv(cust?.name || ""),
          escapeCsv(cust?.phone || ""),
          escapeCsv(cust?.city || ""),
          escapeCsv(cust?.state || ""),
          escapeCsv(cust?.gstin || ""),
          escapeCsv(o.stage),
          escapeCsv(o.status),
          escapeCsv(payStatus),
          o.subtotal.toFixed(2),
          o.discountAmount.toFixed(2),
          o.gstAmount.toFixed(2),
          o.freight.toFixed(2),
          o.grandTotal.toFixed(2),
          paid.toFixed(2),
          balance.toFixed(2),
          escapeCsv(o.nextFollowUpDate ? formatDateIST(o.nextFollowUpDate) : "—"),
          escapeCsv(owner?.name || "—"),
        ].join(",");
      });

    const csvContent = [headers.join(","), ...rows].join("\r\n");
    const dateStr = new Date().toISOString().split("T")[0].replace(/-/g, "");
    const filename = `orders_export_${dateStr}.csv`;

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("Error exporting orders CSV:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "CSV export failed" } },
      { status: 500 }
    );
  }
}

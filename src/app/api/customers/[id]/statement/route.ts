import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Customer } from "@/models/Customer";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { getSessionUser, unauthorizedResponse, notFoundResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { generateStatementPdf } from "@/lib/pdf/generateStatementPdf";
import { StatementEntry } from "@/lib/pdf/StatementTemplate";
import mongoose from "mongoose";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Customer not found");
    }

    const { searchParams } = req.nextUrl;
    const fromParam = searchParams.get("from")?.trim();
    const toParam = searchParams.get("to")?.trim();

    const fromDate = fromParam ? new Date(fromParam) : undefined;
    const toDate = toParam ? new Date(`${toParam}T23:59:59.999Z`) : undefined;

    await connectDB();

    // Data Wall: ownerScope guarantees 404 for unauthorized staff
    const customer = await Customer.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    }).lean();

    if (!customer) {
      return notFoundResponse("Customer not found");
    }

    // Fetch all active/completed orders (exclude cancelled and lost, matching Party 360 totals)
    const orders = await Order.find({
      customerId: customer._id,
      ...ownerScope(user),
      status: { $nin: ["CANCELLED", "LOST"] },
    }).lean();

    const orderIds = orders.map((o) => o._id);

    // Fetch all payments for these orders
    const payments = await Payment.find({
      orderId: { $in: orderIds },
    }).lean();

    // Map order debits
    interface RawEntry {
      date: Date;
      reference: string;
      description: string;
      debit: number;
      credit: number;
    }

    const allEntries: RawEntry[] = [];

    orders.forEach((o) => {
      allEntries.push({
        date: new Date(o.quotationDate),
        reference: o.quotationNo,
        description: `Order Booked (${o.stage})`,
        debit: o.grandTotal,
        credit: 0,
      });
    });

    payments.forEach((p) => {
      const related = orders.find((o) => o._id.toString() === p.orderId.toString());
      allEntries.push({
        date: new Date(p.receivedDate),
        reference: p.referenceNo || p.mode,
        description: `Payment [${p.mode}] for ${related?.quotationNo || "Order"}`,
        debit: 0,
        credit: p.amount,
      });
    });

    // Sort chronologically
    allEntries.sort((a, b) => a.date.getTime() - b.date.getTime());

    // Compute opening balance before fromDate
    let openingBalance = 0;
    const inRangeEntries: StatementEntry[] = [];

    allEntries.forEach((entry) => {
      if (fromDate && entry.date < fromDate) {
        openingBalance += entry.debit - entry.credit;
      } else if (!toDate || entry.date <= toDate) {
        inRangeEntries.push({
          date: entry.date,
          reference: entry.reference,
          description: entry.description,
          debit: entry.debit,
          credit: entry.credit,
          runningBalance: 0, // will compute below
        });
      }
    });

    openingBalance = Math.round(openingBalance * 100) / 100;
    let running = openingBalance;

    inRangeEntries.forEach((row) => {
      running += row.debit - row.credit;
      row.runningBalance = Math.round(running * 100) / 100;
    });

    const closingBalance = Math.round(running * 100) / 100;

    const pdfBuffer = await generateStatementPdf({
      customer: {
        name: customer.name,
        contactPerson: customer.contactPerson,
        phone: customer.phone,
        address: customer.address,
        city: customer.city,
        state: customer.state,
        gstin: customer.gstin,
      },
      fromDate: fromParam,
      toDate: toParam,
      openingBalance,
      closingBalance,
      entries: inRangeEntries,
    });

    const sanitizedPartyName = customer.name.replace(/[^a-zA-Z0-9]/g, "_").slice(0, 20);
    const filename = `Statement_${sanitizedPartyName}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename}"`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch (error) {
    console.error("Error generating party statement PDF:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Statement PDF generation failed" } },
      { status: 500 }
    );
  }
}

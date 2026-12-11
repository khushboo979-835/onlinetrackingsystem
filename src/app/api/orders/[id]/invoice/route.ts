import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Activity } from "@/models/Activity";
import { getOrInitializeSettings } from "@/models/Settings";
import { getNextInvoiceNo } from "@/lib/counters";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/orders/[id]/invoice - Issue and lock tax invoice once using atomic counter
export async function POST(req: NextRequest, props: RouteParams) {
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
      return notFoundResponse("Order not found");
    }

    if (order.status !== "OPEN") {
      return badRequestResponse(`Cannot issue invoice on a ${order.status} order.`);
    }

    if (order.invoiceLocked && order.invoiceNo) {
      return NextResponse.json({
        ok: true,
        data: {
          invoiceNo: order.invoiceNo,
          invoiceDate: order.invoiceDate,
          invoiceLocked: true,
          version: order.version || 1,
        },
      });
    }

    const settings = await getOrInitializeSettings();
    const invoiceNo = await getNextInvoiceNo(settings.invoicePrefix || "INV");
    const now = new Date();

    order.invoiceNo = invoiceNo;
    order.invoiceDate = now;
    order.invoiceLocked = true;
    order.version = (order.version || 1) + 1;
    await order.save();

    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      entity: "ORDER",
      action: "INVOICE_ISSUED",
      byUserId: new mongoose.Types.ObjectId(user.id),
      meta: {
        invoiceNo,
        quotationNo: order.quotationNo,
        grandTotal: order.grandTotal,
      },
      at: now,
    });

    return NextResponse.json({
      ok: true,
      data: {
        invoiceNo,
        invoiceDate: now,
        invoiceLocked: true,
        version: order.version,
      },
    });
  } catch (error) {
    console.error("Error issuing invoice:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to issue invoice" } },
      { status: 500 }
    );
  }
}

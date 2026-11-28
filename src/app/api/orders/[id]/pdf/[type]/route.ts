import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Shipment } from "@/models/Shipment";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { generateOrderPdf } from "@/lib/pdf/generatePdf";
import { PdfDocumentType } from "@/lib/pdf/DocumentTemplate";
import mongoose from "mongoose";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; type: string }>;
}

export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id, type } = await props.params;

    if (!["quotation", "invoice", "challan"].includes(type.toLowerCase())) {
      return badRequestResponse("Invalid PDF type. Options: quotation, invoice, challan");
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order nahi mila");
    }

    await connectDB();

    // Data Wall: ownerScope guarantees staff can only print their own orders
    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    })
      .populate("customerId", "name contactPerson phone address city state gstin")
      .lean();

    if (!order) {
      return notFoundResponse("Order nahi mila");
    }

    const cust = order.customerId as unknown as {
      name: string;
      contactPerson?: string;
      phone?: string;
      address?: string;
      city?: string;
      state?: string;
      gstin?: string;
    } | null;

    if (!cust) {
      return notFoundResponse("Customer nahi mila");
    }

    let docNumber = order.quotationNo;
    let docDate = order.quotationDate;
    let docItems = order.items;
    let docShipping = order.shipping;

    if (type.toLowerCase() === "challan") {
      const shipmentId = req.nextUrl.searchParams.get("shipmentId");
      if (shipmentId && mongoose.Types.ObjectId.isValid(shipmentId)) {
        const shipment = await Shipment.findOne({
          _id: new mongoose.Types.ObjectId(shipmentId),
          orderId: order._id,
          ...ownerScope(user),
        }).lean();

        if (shipment) {
          docNumber = shipment.challanNo || shipment.shipmentNo;
          docDate = shipment.dispatchDate;
          docShipping = {
            transporter: shipment.transporter,
            lrNumber: shipment.lrNumber,
            vehicleNo: shipment.vehicleNo,
            dispatchDate: shipment.dispatchDate,
          };
          docItems = shipment.items.map((it) => ({
            description: it.description,
            size: it.size || "",
            hsn: "7308",
            qty: it.qty,
            unit: it.unit || "NOS",
            rate: 0,
            amount: 0,
          }));
        }
      }
    }

    const pdfBuffer = await generateOrderPdf({
      type: type.toLowerCase() as PdfDocumentType,
      order: {
        quotationNo: docNumber,
        quotationDate: docDate,
        validTill: order.validTill,
        items: docItems,
        subtotal: order.subtotal,
        discountPercent: order.discountPercent,
        discountAmount: order.discountAmount,
        gstPercent: order.gstPercent,
        gstAmount: order.gstAmount,
        freight: order.freight,
        roundOff: order.roundOff,
        grandTotal: order.grandTotal,
        terms: order.terms,
        shipping: docShipping,
      },
      customer: {
        name: cust.name,
        contactPerson: cust.contactPerson,
        phone: cust.phone,
        address: cust.address,
        city: cust.city,
        state: cust.state,
        gstin: cust.gstin,
      },
    });

    // Clean filename e.g. QT-2627-0001_SharmaConstruction.pdf
    const sanitizedQuotationNo = order.quotationNo.replace(/\//g, "-");
    const sanitizedPartyName = cust.name.replace(/[^a-zA-Z0-9]/g, "_").slice(0, 20);
    const filename = `${sanitizedQuotationNo}_${sanitizedPartyName}_${type}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename}"`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch (error) {
    console.error("Error generating PDF:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "PDF generate karne me samasya aayi" } },
      { status: 500 }
    );
  }
}

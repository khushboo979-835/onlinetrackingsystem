import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Shipment } from "@/models/Shipment";
import { getOrInitializeSettings } from "@/models/Settings";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { calculateOrderTotals } from "@/lib/totals";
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
      return notFoundResponse("Order not found");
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
      return notFoundResponse("Order not found");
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
      return notFoundResponse("Customer not found");
    }

    const docType = type.toLowerCase() as PdfDocumentType;
    let docNumber = docType === "invoice" ? order.invoiceNo || order.quotationNo : order.quotationNo;
    let docDate = docType === "invoice" && order.invoiceDate ? order.invoiceDate : order.quotationDate;
    let docItems = order.items;
    let docShipping = docType === "quotation" ? undefined : order.shipping;
    let docSubtotal = order.subtotal;
    let docDiscountAmount = order.discountAmount;
    let docGstAmount = order.gstAmount;
    let docFreight = order.freight;
    let docRoundOff = order.roundOff;
    let docGrandTotal = order.grandTotal;

    const shipmentId = req.nextUrl.searchParams.get("shipmentId");
    if ((docType === "challan" || docType === "invoice") && shipmentId && mongoose.Types.ObjectId.isValid(shipmentId)) {
      const shipment = await Shipment.findOne({
        _id: new mongoose.Types.ObjectId(shipmentId),
        orderId: order._id,
        ...ownerScope(user),
      }).lean();

      if (shipment) {
        docNumber =
          docType === "invoice"
            ? shipment.invoiceNo || order.invoiceNo || shipment.challanNo || order.quotationNo
            : shipment.challanNo || shipment.shipmentNo;
        docDate = shipment.dispatchDate;
        docShipping = {
          transporter: shipment.transporter,
          lrNumber: shipment.lrNumber,
          vehicleNo: shipment.vehicleNo,
          dispatchDate: shipment.dispatchDate,
        };

        const rawShipmentItems = shipment.items.map((it) => {
          const matchedOrderItem = order.items.find(
            (oi) => oi._id?.toString() === it.orderItemId
          );
          const rate = docType === "invoice" ? matchedOrderItem?.rate || 0 : 0;
          return {
            description: it.description,
            size: it.size || matchedOrderItem?.size || "",
            hsn: matchedOrderItem?.hsn || "7308",
            qty: it.qty,
            unit: it.unit || matchedOrderItem?.unit || "NOS",
            rate,
          };
        });

        if (docType === "invoice") {
          const settings = await getOrInitializeSettings();
          const computed = calculateOrderTotals(
            rawShipmentItems,
            order.discountPercent || 0,
            order.gstPercent || 18,
            shipment.freightAmount || 0,
            settings.state,
            cust.state,
            settings.freightGstMode
          );
          docItems = computed.items.map((ci) => ({
            ...ci,
            size: ci.size || "",
            hsn: ci.hsn || "7308",
          }));
          docSubtotal = computed.subtotal;
          docDiscountAmount = computed.discountAmount;
          docGstAmount = computed.gstAmount;
          docFreight = computed.freight;
          docRoundOff = computed.roundOff;
          docGrandTotal = computed.grandTotal;
        } else {
          docItems = rawShipmentItems.map((ci) => ({ ...ci, amount: 0 }));
        }
      }
    }

    const pdfBuffer = await generateOrderPdf({
      type: docType,
      order: {
        quotationNo: docNumber,
        quotationDate: docDate,
        validTill: order.validTill,
        items: docItems,
        subtotal: docSubtotal,
        discountPercent: order.discountPercent,
        discountAmount: docDiscountAmount,
        gstPercent: order.gstPercent,
        gstAmount: docGstAmount,
        freight: docFreight,
        roundOff: docRoundOff,
        grandTotal: docGrandTotal,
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
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to generate PDF" } },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Attachment } from "@/models/Attachment";
import { Shipment } from "@/models/Shipment";
import { getCompanyConfig } from "@/lib/pdf/companyConfig";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { buildPublicTrackingPayload } from "@/lib/publicTracking";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ token: string }>;
}

// GET /api/track/[token] - Public rate-limited sanitized tracking JSON
export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const ip = getClientIp(req.headers);
    const rate = checkRateLimit(`track_api:${ip}`, 60, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: "Too many tracking requests. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    const { token } = await props.params;
    if (!token || token.length < 32) {
      return NextResponse.json({ ok: false, error: "Invalid tracking token" }, { status: 404 });
    }

    await connectDB();

    const [company, order] = await Promise.all([
      getCompanyConfig(),
      Order.findOne({ publicToken: token, publicEnabled: true })
        .populate("customerId", "name city state")
        .lean(),
    ]);

    if (!order) {
      return NextResponse.json(
        { ok: false, error: "Tracking link is inactive or revoked." },
        { status: 404 }
      );
    }

    const [publicAttachments, publicShipments] = await Promise.all([
      Attachment.find({ orderId: order._id, visibleToCustomer: true })
        .sort({ createdAt: -1 })
        .lean(),
      Shipment.find({ orderId: order._id }).sort({ dispatchDate: -1 }).lean(),
    ]);

    const cust = order.customerId as unknown as {
      name: string;
      city?: string;
      state?: string;
    } | null;

    const payload = buildPublicTrackingPayload({
      company: {
        name: company.name,
        logoUrl: company.logoUrl,
        phone: company.phone,
        address: company.address,
      },
      order: {
        quotationNo: order.quotationNo,
        quotationDate: order.quotationDate,
        stage: order.stage,
        stageDates: order.stageDates as Record<string, Date | string | undefined>,
        customerName: cust?.name || "Customer Order",
        city: cust?.city,
        state: cust?.state,
        items: order.items,
      },
      shipments: publicShipments.map((s) => ({
        id: s._id.toString(),
        challanNo: s.challanNo,
        shipmentNo: s.shipmentNo,
        transporter: s.transporter,
        lrNumber: s.lrNumber,
        vehicleNo: s.vehicleNo,
        dispatchDate: s.dispatchDate,
        status: s.status,
        items: s.items,
      })),
      attachments: publicAttachments.map((a) => ({
        id: a._id.toString(),
        url: a.url,
        caption: a.caption,
        kind: a.kind,
        stage: a.stage,
        visibleToCustomer: Boolean(a.visibleToCustomer),
      })),
    });

    return NextResponse.json(
      { ok: true, data: payload },
      {
        headers: {
          "X-Robots-Tag": "noindex, nofollow",
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("Public tracking API error:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to load tracking details" },
      { status: 500 }
    );
  }
}

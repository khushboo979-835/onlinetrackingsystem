import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Attachment } from "@/models/Attachment";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/orders/[id]/attachments - List attachments
export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    const { searchParams } = req.nextUrl;
    const stage = searchParams.get("stage");
    const kind = searchParams.get("kind");

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    const filter: Record<string, unknown> = {
      orderId: order._id,
      ...ownerScope(user),
    };

    if (stage) filter.stage = stage;
    if (kind) filter.kind = kind;

    const attachments = await Attachment.find(filter)
      .populate("uploadedBy", "name email")
      .sort({ createdAt: -1 })
      .lean();

    const formatted = attachments.map((att) => {
      const uploader = att.uploadedBy as unknown as { _id: mongoose.Types.ObjectId; name: string } | null;
      return {
        id: att._id.toString(),
        stage: att.stage,
        kind: att.kind,
        url: att.url,
        publicId: att.publicId,
        resourceType: att.resourceType,
        caption: att.caption || "",
        visibleToCustomer: att.visibleToCustomer,
        uploadedBy: uploader ? { id: uploader._id.toString(), name: uploader.name } : null,
        createdAt: att.createdAt,
      };
    });

    return NextResponse.json({
      ok: true,
      data: formatted,
    });
  } catch (error) {
    console.error("Error fetching attachments:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to load attachments" } },
      { status: 500 }
    );
  }
}

// POST /api/orders/[id]/attachments - Save uploaded attachment record
export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    const body = await req.json();
    const { stage, kind, url, publicId, resourceType, caption, visibleToCustomer, shipmentId } = body;

    if (!url || !publicId) {
      return badRequestResponse("URL and publicId are required");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    const attachment = await Attachment.create({
      ownerId: order.ownerId,
      orderId: order._id,
      shipmentId: shipmentId && mongoose.Types.ObjectId.isValid(shipmentId)
        ? new mongoose.Types.ObjectId(shipmentId)
        : undefined,
      stage: stage || order.stage,
      kind: kind || "PHOTO",
      url,
      publicId,
      resourceType: resourceType || "image",
      caption: caption?.trim(),
      visibleToCustomer: Boolean(visibleToCustomer),
      uploadedBy: new mongoose.Types.ObjectId(user.id),
    });

    // Write Activity
    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      action: "ATTACHMENT_UPLOADED",
      byUserId: new mongoose.Types.ObjectId(user.id),
      meta: {
        attachmentId: attachment._id,
        kind: attachment.kind,
        stage: attachment.stage,
        visibleToCustomer: attachment.visibleToCustomer,
      },
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: {
        id: attachment._id.toString(),
        url: attachment.url,
        kind: attachment.kind,
        visibleToCustomer: attachment.visibleToCustomer,
      },
    });
  } catch (error) {
    console.error("Error saving attachment:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to save attachment" } },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Attachment } from "@/models/Attachment";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import cloudinary from "@/lib/cloudinary";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; attachmentId: string }>;
}

// PATCH /api/orders/[id]/attachments/[attachmentId] - Toggle visibleToCustomer or update caption
export async function PATCH(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id, attachmentId } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(attachmentId)) {
      return notFoundResponse("Record not found");
    }

    const body = await req.json();
    const hasVisibility = typeof body.visibleToCustomer === "boolean";
    const hasCaption = typeof body.caption === "string";

    if (!hasVisibility && !hasCaption) {
      return badRequestResponse("Provide visibleToCustomer or caption to update");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    const attachment = await Attachment.findOne({
      _id: new mongoose.Types.ObjectId(attachmentId),
      orderId: order._id,
      ...ownerScope(user),
    });

    if (!attachment) {
      return notFoundResponse("Attachment not found");
    }

    const prevVisibility = attachment.visibleToCustomer;
    if (hasVisibility) {
      attachment.visibleToCustomer = body.visibleToCustomer;
    }
    if (hasCaption) {
      attachment.caption = body.caption.trim();
    }

    await attachment.save();

    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      action: "ATTACHMENT_UPDATED",
      byUserId: new mongoose.Types.ObjectId(user.id),
      meta: {
        attachmentId,
        visibleToCustomer: attachment.visibleToCustomer,
        previousVisibleToCustomer: prevVisibility,
      },
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: {
        id: attachment._id.toString(),
        visibleToCustomer: attachment.visibleToCustomer,
        caption: attachment.caption || "",
      },
    });
  } catch (error) {
    console.error("Error updating attachment:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to update attachment" } },
      { status: 500 }
    );
  }
}

// DELETE /api/orders/[id]/attachments/[attachmentId] - Delete attachment
export async function DELETE(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id, attachmentId } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(attachmentId)) {
      return notFoundResponse("Record not found");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    const attachment = await Attachment.findOne({
      _id: new mongoose.Types.ObjectId(attachmentId),
      orderId: order._id,
      ...ownerScope(user),
    });

    if (!attachment) {
      return notFoundResponse("Attachment not found");
    }

    // Attempt to delete from Cloudinary (respect raw PDFs vs images)
    try {
      if (attachment.publicId) {
        await cloudinary.uploader.destroy(attachment.publicId, {
          resource_type: attachment.resourceType === "raw" ? "raw" : "image",
        });
      }
    } catch (cErr) {
      console.warn("Cloudinary delete warning:", cErr);
    }

    await Attachment.deleteOne({ _id: attachment._id });

    // Log Activity
    await Activity.create({
      ownerId: order.ownerId,
      orderId: order._id,
      action: "ATTACHMENT_DELETED",
      byUserId: new mongoose.Types.ObjectId(user.id),
      meta: {
        attachmentId,
        kind: attachment.kind,
      },
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: { message: "Attachment deleted successfully" },
    });
  } catch (error) {
    console.error("Error deleting attachment:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to delete attachment" } },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Attachment } from "@/models/Attachment";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import cloudinary from "@/lib/cloudinary";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string; attachmentId: string }>;
}

// DELETE /api/orders/[id]/attachments/[attachmentId] - Delete attachment
export async function DELETE(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id, attachmentId } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(attachmentId)) {
      return notFoundResponse("Record nahi mila");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order nahi mila");
    }

    const attachment = await Attachment.findOne({
      _id: new mongoose.Types.ObjectId(attachmentId),
      orderId: order._id,
      ...ownerScope(user),
    });

    if (!attachment) {
      return notFoundResponse("Attachment nahi mila");
    }

    // Attempt to delete from Cloudinary
    try {
      if (attachment.publicId) {
        await cloudinary.uploader.destroy(attachment.publicId);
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
      data: { message: "Attachment safaltapoorvak hata diya gaya" },
    });
  } catch (error) {
    console.error("Error deleting attachment:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Attachment delete nahi ho paya" } },
      { status: 500 }
    );
  }
}

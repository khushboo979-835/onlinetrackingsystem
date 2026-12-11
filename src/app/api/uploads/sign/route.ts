import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import cloudinary from "@/lib/cloudinary";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

// POST /api/uploads/sign - Generate signed parameters for direct browser upload to Cloudinary
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const body = await req.json();
    const { orderId, stage, fileSize, fileType, purpose } = body;

    // Validate size (max 10MB)
    if (fileSize && Number(fileSize) > 10 * 1024 * 1024) {
      return badRequestResponse("File size cannot exceed 10MB");
    }

    // Validate file type (images and pdf only)
    if (fileType && !fileType.startsWith("image/") && fileType !== "application/pdf") {
      return badRequestResponse("Only image (JPG, PNG) or PDF documents can be uploaded");
    }

    let folder = `scans/${user.id}`;

    if (orderId) {
      if (!mongoose.Types.ObjectId.isValid(orderId)) {
        return badRequestResponse("Valid orderId is required");
      }

      await connectDB();

      // Verify order exists and belongs to current user's data wall
      const order = await Order.findOne({
        _id: new mongoose.Types.ObjectId(orderId),
        ...ownerScope(user),
      });

      if (!order) {
        return notFoundResponse("Order not found");
      }

      const sanitizedStage = (stage || "general").toLowerCase().replace(/[^a-z0-9_-]/g, "");
      folder = `orders/${orderId}/${sanitizedStage}`;
    } else if (purpose === "logo") {
      if (user.role !== "admin") {
        return notFoundResponse("Page or resource not found");
      }
      folder = "company/logo";
    } else if (purpose !== "scan") {
      return badRequestResponse("Valid orderId or valid purpose ('scan' | 'logo') is required");
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json(
        { ok: false, error: { code: "CONFIG_ERROR", message: "Cloudinary keys missing in environment" } },
        { status: 500 }
      );
    }

    const timestamp = Math.round(new Date().getTime() / 1000);

    // Cloudinary signature parameters
    const paramsToSign = {
      folder,
      timestamp,
    };

    const signature = cloudinary.utils.api_sign_request(paramsToSign, apiSecret);

    return NextResponse.json({
      ok: true,
      data: {
        signature,
        timestamp,
        apiKey,
        cloudName,
        folder,
      },
    });
  } catch (error) {
    console.error("Error signing upload request:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Upload signature failed" } },
      { status: 500 }
    );
  }
}

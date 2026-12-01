import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { getSessionUser, unauthorizedResponse, notFoundResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import crypto from "crypto";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/orders/[id]/token - Regenerate public tracking token or toggle public access
export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order not found");
    }

    const body = await req.json();
    const { action } = body; // "regenerate" or "toggle"

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order not found");
    }

    if (action === "regenerate") {
      order.publicToken = crypto.randomBytes(32).toString("hex");
      order.publicEnabled = true;
    } else if (action === "toggle") {
      order.publicEnabled = !order.publicEnabled;
    }

    await order.save();

    return NextResponse.json({
      ok: true,
      data: {
        publicToken: order.publicToken,
        publicEnabled: order.publicEnabled,
      },
    });
  } catch (error) {
    console.error("Error updating public tracking token:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to update tracking token" } },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Order } from "@/models/Order";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/orders/[id]/activity - Audit trail of changes
export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Order nahi mila");
    }

    await connectDB();

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!order) {
      return notFoundResponse("Order nahi mila");
    }

    const activities = await Activity.find({ orderId: order._id })
      .populate("byUserId", "name email role")
      .sort({ at: -1 })
      .lean();

    const formatted = activities.map((act) => {
      const userRef = act.byUserId as unknown as { _id: mongoose.Types.ObjectId; name: string; role: string } | null;
      return {
        id: act._id.toString(),
        action: act.action,
        fromStage: act.fromStage || "",
        toStage: act.toStage || "",
        meta: act.meta || {},
        user: userRef
          ? {
              id: userRef._id.toString(),
              name: userRef.name,
              role: userRef.role,
            }
          : null,
        at: act.at,
      };
    });

    return NextResponse.json({
      ok: true,
      data: formatted,
    });
  } catch (error) {
    console.error("Error fetching activity:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Activity history load nahi ho payi" } },
      { status: 500 }
    );
  }
}

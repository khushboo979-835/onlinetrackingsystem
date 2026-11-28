import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Customer } from "@/models/Customer";
import { FollowUp } from "@/models/FollowUp";
import { getSessionUser, unauthorizedResponse, notFoundResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/customers/[id]/followups - Timeline of all follow-ups for this party across all orders
export async function GET(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Customer nahi mila");
    }

    await connectDB();

    const customer = await Customer.findOne({
      _id: new mongoose.Types.ObjectId(id),
      ...ownerScope(user),
    });

    if (!customer) {
      return notFoundResponse("Customer nahi mila");
    }

    const followups = await FollowUp.find({
      customerId: customer._id,
      ...ownerScope(user),
    })
      .populate("orderId", "quotationNo stage")
      .sort({ doneAt: -1 })
      .lean();

    const formatted = followups.map((f) => {
      const ord = f.orderId as unknown as { _id: mongoose.Types.ObjectId; quotationNo: string; stage: string } | null;
      return {
        id: f._id.toString(),
        doneAt: f.doneAt,
        mode: f.mode,
        note: f.note,
        outcome: f.outcome || "",
        nextDate: f.nextDate,
        quotationNo: ord?.quotationNo || "—",
        stage: ord?.stage || "",
      };
    });

    return NextResponse.json({
      ok: true,
      data: formatted,
    });
  } catch (error) {
    console.error("Error fetching customer followups:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Follow-up timeline load nahi ho payi" } },
      { status: 500 }
    );
  }
}

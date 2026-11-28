import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Customer } from "@/models/Customer";
import { User } from "@/models/User";
import { getSessionUser, forbiddenResponse, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/customers/[id]/reassign - Admin reassigns customer to another staff
export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();
    if (user.role !== "admin") return forbiddenResponse();

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Customer nahi mila");
    }

    const body = await req.json();
    const { newOwnerId } = body;

    if (!newOwnerId || !mongoose.Types.ObjectId.isValid(newOwnerId)) {
      return badRequestResponse("Kripya valid staff member chunein");
    }

    await connectDB();
    const targetUser = await User.findById(newOwnerId);
    if (!targetUser || !targetUser.isActive) {
      return badRequestResponse("Chuna gaya staff member active nahi hai");
    }

    const customer = await Customer.findById(id);
    if (!customer) {
      return notFoundResponse("Customer nahi mila");
    }

    // Check if new owner already has a customer with this phone
    const phoneConflict = await Customer.findOne({
      _id: { $ne: customer._id },
      ownerId: new mongoose.Types.ObjectId(newOwnerId),
      phone: customer.phone,
    });

    if (phoneConflict) {
      return badRequestResponse(
        `${targetUser.name} ke paas is phone number se pehle se party '${phoneConflict.name}' darj hai.`
      );
    }

    customer.ownerId = new mongoose.Types.ObjectId(newOwnerId);
    await customer.save();

    return NextResponse.json({
      ok: true,
      data: {
        id: customer._id.toString(),
        name: customer.name,
        newOwner: {
          id: targetUser._id.toString(),
          name: targetUser.name,
        },
      },
    });
  } catch (error) {
    console.error("Error reassigning customer:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Customer reassign nahi ho paya" } },
      { status: 500 }
    );
  }
}

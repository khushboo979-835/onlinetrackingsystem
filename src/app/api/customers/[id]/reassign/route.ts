import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Customer } from "@/models/Customer";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { FollowUp } from "@/models/FollowUp";
import { Shipment } from "@/models/Shipment";
import { Attachment } from "@/models/Attachment";
import { Activity } from "@/models/Activity";
import { User } from "@/models/User";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/customers/[id]/reassign - Admin reassigns customer & linked orders to another staff
export async function POST(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();
    if (user.role !== "admin") return notFoundResponse("Page or resource not found");

    const { id } = await props.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Customer not found");
    }

    const body = await req.json();
    const { newOwnerId } = body;

    if (!newOwnerId || !mongoose.Types.ObjectId.isValid(newOwnerId)) {
      return badRequestResponse("Please select a valid staff member");
    }

    await connectDB();
    const targetUser = await User.findById(newOwnerId);
    if (!targetUser || !targetUser.isActive) {
      return badRequestResponse("The selected staff member is not active");
    }

    const customer = await Customer.findById(id);
    if (!customer) {
      return notFoundResponse("Customer not found");
    }

    // Check if new owner already has a customer with this phone
    const phoneConflict = await Customer.findOne({
      _id: { $ne: customer._id },
      ownerId: new mongoose.Types.ObjectId(newOwnerId),
      phone: customer.phone,
    });

    if (phoneConflict) {
      return badRequestResponse(
        `${targetUser.name} already has a party '${phoneConflict.name}' registered with this phone number.`
      );
    }

    const previousOwnerId = customer.ownerId;
    const newOwnerObjectId = new mongoose.Types.ObjectId(newOwnerId);
    customer.ownerId = newOwnerObjectId;
    await customer.save();

    // Reassign linked orders and order sub-records so the new owner has full access
    const customerOrders = await Order.find({ customerId: customer._id }, "_id").lean();
    const orderIds = customerOrders.map((o) => o._id);

    if (orderIds.length > 0) {
      await Promise.all([
        Order.updateMany({ _id: { $in: orderIds } }, { $set: { ownerId: newOwnerObjectId } }),
        Payment.updateMany({ orderId: { $in: orderIds } }, { $set: { ownerId: newOwnerObjectId } }),
        FollowUp.updateMany({ orderId: { $in: orderIds } }, { $set: { ownerId: newOwnerObjectId } }),
        Shipment.updateMany({ orderId: { $in: orderIds } }, { $set: { ownerId: newOwnerObjectId } }),
        Attachment.updateMany({ orderId: { $in: orderIds } }, { $set: { ownerId: newOwnerObjectId } }),
      ]);

      await Activity.create({
        ownerId: newOwnerObjectId,
        orderId: orderIds[0],
        entity: "CUSTOMER",
        action: "CUSTOMER_REASSIGNED",
        byUserId: new mongoose.Types.ObjectId(user.id),
        meta: {
          customerId: customer._id.toString(),
          fromOwnerId: previousOwnerId.toString(),
          toOwnerId: newOwnerId,
          toOwnerName: targetUser.name,
          reassignedOrdersCount: orderIds.length,
        },
        at: new Date(),
      });
    }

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
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to reassign customer" } },
      { status: 500 }
    );
  }
}

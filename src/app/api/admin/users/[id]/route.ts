import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import { updateUserSchema } from "@/lib/validators/auth";
import bcrypt from "bcryptjs";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// PATCH /api/admin/users/[id] - Toggle isActive or reset password
export async function PATCH(req: NextRequest, props: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();
    // Non-admin staff get 404
    if (user.role !== "admin") return notFoundResponse("Page ya resource nahi mila");

    const { id } = await props.params;

    const body = await req.json();
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid input");
    }

    await connectDB();
    const targetUser = await User.findById(id);
    if (!targetUser) {
      return notFoundResponse("User nahi mila");
    }

    // Prevent deactivating own account
    if (id === user.id && parsed.data.isActive === false) {
      return badRequestResponse("Aap apna account deactivate nahi kar sakte");
    }

    if (parsed.data.isActive === true && !targetUser.isActive && targetUser.role === "staff") {
      const activeStaffCount = await User.countDocuments({ role: "staff", isActive: true });
      if (activeStaffCount >= 4) {
        return badRequestResponse(
          "Maximum 4 active staff accounts allowed. Please deactivate another staff member before activating this account."
        );
      }
    }

    if (parsed.data.isActive !== undefined) {
      targetUser.isActive = parsed.data.isActive;
    }

    if (parsed.data.password) {
      targetUser.passwordHash = await bcrypt.hash(parsed.data.password, 10);
      targetUser.mustChangePassword = true;
    }

    await targetUser.save();

    return NextResponse.json({
      ok: true,
      data: {
        id: targetUser._id.toString(),
        name: targetUser.name,
        email: targetUser.email,
        role: targetUser.role,
        isActive: targetUser.isActive,
      },
    });
  } catch (error) {
    console.error("Error updating user:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to update user" } },
      { status: 500 }
    );
  }
}

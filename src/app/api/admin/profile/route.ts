import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { getSessionUser, unauthorizedResponse, notFoundResponse, badRequestResponse } from "@/lib/session";
import bcrypt from "bcryptjs";
import { z } from "zod";

const updateProfileSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newEmail: z.string().email("Valid email is required").optional(),
  newPassword: z.string().min(8, "New password must be at least 8 characters").optional(),
  name: z.string().min(2).optional(),
});

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser) return unauthorizedResponse();

    // Admin only
    if (sessionUser.role !== "admin") {
      return notFoundResponse();
    }

    const body = await req.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid input");
    }

    const { currentPassword, newEmail, newPassword, name } = parsed.data;

    await connectDB();
    const adminUser = await User.findById(sessionUser.id);
    if (!adminUser) {
      return notFoundResponse("Admin user not found");
    }

    // Verify current password
    const isMatch = await bcrypt.compare(currentPassword, adminUser.passwordHash);
    if (!isMatch) {
      return badRequestResponse("Current password is incorrect");
    }

    if (newEmail) {
      const normalizedEmail = newEmail.toLowerCase().trim();
      if (normalizedEmail !== adminUser.email) {
        const existing = await User.findOne({ email: normalizedEmail });
        if (existing) {
          return badRequestResponse("This email is already registered to another account");
        }
        adminUser.email = normalizedEmail;
      }
    }

    if (name) {
      adminUser.name = name.trim();
    }

    if (newPassword) {
      adminUser.passwordHash = await bcrypt.hash(newPassword, 10);
    }

    await adminUser.save();

    return NextResponse.json({
      ok: true,
      message: "Admin credentials successfully updated",
      data: {
        id: adminUser._id.toString(),
        name: adminUser.name,
        email: adminUser.email,
        role: adminUser.role,
      },
    });
  } catch (error) {
    console.error("Update admin profile error:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to update profile" } },
      { status: 500 }
    );
  }
}

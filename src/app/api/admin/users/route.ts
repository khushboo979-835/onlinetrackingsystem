import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { getSessionUser, notFoundResponse, unauthorizedResponse, badRequestResponse } from "@/lib/session";
import { createUserSchema } from "@/lib/validators/auth";
import bcrypt from "bcryptjs";

export const dynamic = "force-dynamic";

// GET /api/admin/users - Admin lists all staff/users
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();
    // Non-admin staff get 404
    if (user.role !== "admin") return notFoundResponse("Page ya resource nahi mila");

    await connectDB();
    const users = await User.find({}, "_id name email role isActive createdAt updatedAt")
      .sort({ createdAt: -1 })
      .lean();

    const formatted = users.map((u) => ({
      id: u._id.toString(),
      name: u.name,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));

    return NextResponse.json({ ok: true, data: formatted });
  } catch (error) {
    console.error("Error fetching users:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to fetch users" } },
      { status: 500 }
    );
  }
}

// POST /api/admin/users - Admin creates new user
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();
    // Non-admin staff get 404
    if (user.role !== "admin") return notFoundResponse("Page ya resource nahi mila");

    const body = await req.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid input");
    }

    const { name, email, password, role } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();

    await connectDB();

    if (role === "staff") {
      const activeStaffCount = await User.countDocuments({ role: "staff", isActive: true });
      if (activeStaffCount >= 4) {
        return badRequestResponse(
          "Maximum 4 active staff accounts allowed on the system. Please deactivate an existing staff member first."
        );
      }
    }

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return badRequestResponse("Is email se pehle hi account bana hua hai");
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const newUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role,
      isActive: true,
      mustChangePassword: true,
    });

    return NextResponse.json({
      ok: true,
      data: {
        id: newUser._id.toString(),
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        isActive: newUser.isActive,
      },
    });
  } catch (error) {
    console.error("Error creating user:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to create user" } },
      { status: 500 }
    );
  }
}

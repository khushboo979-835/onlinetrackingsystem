import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Customer } from "@/models/Customer";
import { getSessionUser, unauthorizedResponse, badRequestResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { customerSchema } from "@/lib/validators/customer";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

// GET /api/customers - List parties with search, filters, pagination, and data wall
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { searchParams } = req.nextUrl;
    const search = searchParams.get("search")?.trim() || "";
    const city = searchParams.get("city")?.trim() || "";
    const filterOwnerId = searchParams.get("ownerId")?.trim() || "";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
    const skip = (page - 1) * limit;

    await connectDB();

    // Data Wall: Spreading ownerScope(user) guarantees staff ONLY see their own parties
    const baseFilter: Record<string, unknown> = {
      ...ownerScope(user),
    };

    // If admin explicitly requested a specific staff filter
    if (user.role === "admin" && filterOwnerId) {
      if (mongoose.Types.ObjectId.isValid(filterOwnerId)) {
        baseFilter.ownerId = new mongoose.Types.ObjectId(filterOwnerId);
      }
    }

    if (city) {
      const escapedCity = city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      baseFilter.city = { $regex: new RegExp(escapedCity, "i") };
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(escaped, "i");
      const rawDigits = search.replace(/\D/g, "");
      const hasPlus91 = /^\s*\+91/.test(search) || (rawDigits.length === 12 && rawDigits.startsWith("91"));
      const normalizedDigits =
        hasPlus91 && rawDigits.startsWith("91") && rawDigits.length >= 4
          ? rawDigits.slice(2)
          : rawDigits.length === 11 && rawDigits.startsWith("0")
          ? rawDigits.slice(1)
          : rawDigits;
      const phoneRegex = normalizedDigits.length >= 2 ? new RegExp(normalizedDigits) : searchRegex;

      baseFilter.$or = [
        { name: searchRegex },
        { phone: phoneRegex },
        { whatsapp: phoneRegex },
        { contactPerson: searchRegex },
        { city: searchRegex },
        { gstin: searchRegex },
      ];
    }

    const [customers, total] = await Promise.all([
      Customer.find(baseFilter)
        .populate("ownerId", "name email")
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Customer.countDocuments(baseFilter),
    ]);

    const formatted = customers.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      contactPerson: c.contactPerson || "",
      phone: c.phone,
      whatsapp: c.whatsapp || "",
      email: c.email || "",
      address: c.address || "",
      city: c.city || "",
      state: c.state || "",
      pincode: c.pincode || "",
      gstin: c.gstin || "",
      notes: c.notes || "",
      owner: c.ownerId
        ? {
            id: (c.ownerId as unknown as { _id: mongoose.Types.ObjectId })._id.toString(),
            name: (c.ownerId as unknown as { name: string }).name,
            email: (c.ownerId as unknown as { email: string }).email,
          }
        : null,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));

    return NextResponse.json({
      ok: true,
      data: {
        customers: formatted,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error("Error listing customers:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to fetch parties" } },
      { status: 500 }
    );
  }
}

// POST /api/customers - Create new party
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const body = await req.json();
    const parsed = customerSchema.safeParse(body);
    if (!parsed.success) {
      return badRequestResponse(parsed.error.errors[0]?.message || "Invalid input");
    }

    const {
      name,
      contactPerson,
      phone,
      whatsapp,
      email,
      address,
      city,
      state,
      pincode,
      gstin,
      notes,
      ownerId: requestedOwnerId,
    } = parsed.data;

    await connectDB();

    // Owner ID is taken from session; admin can optionally assign to specific staff
    let targetOwnerId = user.id;
    if (user.role === "admin" && requestedOwnerId) {
      if (mongoose.Types.ObjectId.isValid(requestedOwnerId)) {
        targetOwnerId = requestedOwnerId;
      }
    }

    // Check duplicate (ownerId + normalized phone)
    const existingPhone = await Customer.findOne({
      ownerId: new mongoose.Types.ObjectId(targetOwnerId),
      phone,
    });

    if (existingPhone) {
      return badRequestResponse(
        `A party '${existingPhone.name}' is already registered with this phone number (${phone}).`
      );
    }

    // Check duplicate name for warning flag (regex-safe)
    const escapedName = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const duplicateName = await Customer.findOne({
      ownerId: new mongoose.Types.ObjectId(targetOwnerId),
      name: { $regex: new RegExp(`^${escapedName}$`, "i") },
    });

    const newCustomer = await Customer.create({
      ownerId: new mongoose.Types.ObjectId(targetOwnerId),
      name: name.trim(),
      contactPerson,
      phone,
      whatsapp: whatsapp || phone,
      email: email || undefined,
      address,
      city,
      state,
      pincode,
      gstin,
      notes,
    });

    return NextResponse.json({
      ok: true,
      data: {
        id: newCustomer._id.toString(),
        name: newCustomer.name,
        phone: newCustomer.phone,
        warning: duplicateName
          ? `Warning: A party named '${name}' is already registered.`
          : undefined,
      },
    });
  } catch (error: unknown) {
    console.error("Error creating customer:", error);
    if (error && typeof error === "object" && "code" in error && (error as { code: number }).code === 11000) {
      return badRequestResponse("This phone number is already registered for this staff member.");
    }
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to save party" } },
      { status: 500 }
    );
  }
}

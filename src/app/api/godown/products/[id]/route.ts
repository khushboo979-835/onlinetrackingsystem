import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Product from "@/models/Product";
import { getSingleProductStock, getProductReservationDetails } from "@/lib/stock";
import { getSessionUser, unauthorizedResponse, notFoundResponse } from "@/lib/session";
import mongoose from "mongoose";
import { z } from "zod";

const updateProductSchema = z.object({
  name: z.string().min(2).optional(),
  size: z.string().optional(),
  hsn: z.string().optional(),
  unit: z.enum(["NOS", "KG", "MTR", "SET", "SQM"]).optional(),
  category: z.enum(["FINISHED", "RAW"]).optional(),
  defaultRate: z.coerce.number().min(0).optional(),
  gstPercent: z.coerce.number().min(0).max(28).optional(),
  minStockLevel: z.coerce.number().min(0).optional(),
  godownLocation: z.string().optional(),
  isActive: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Product not found");
    }

    await connectDB();

    const stockInfo = await getSingleProductStock(id);
    if (!stockInfo) {
      return notFoundResponse("Product not found");
    }

    // DATA WALL: Reservation breakdown by party is STRICTLY ADMIN-ONLY
    let reservations: unknown[] = [];
    if (user.role === "admin") {
      reservations = await getProductReservationDetails(id);
    }

    return NextResponse.json({
      ok: true,
      data: {
        product: stockInfo,
        reservations,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to fetch product details";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    if (user.role !== "admin") {
      return notFoundResponse("Page or resource not found");
    }

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return notFoundResponse("Product not found");
    }

    const body = await req.json();
    const parsed = updateProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
    }

    await connectDB();

    const product = await Product.findById(id);
    if (!product) {
      return notFoundResponse("Product not found");
    }

    if (parsed.data.name !== undefined) product.name = parsed.data.name;
    if (parsed.data.size !== undefined) product.size = parsed.data.size;
    if (parsed.data.hsn !== undefined) product.hsn = parsed.data.hsn;
    if (parsed.data.unit !== undefined) product.unit = parsed.data.unit;
    if (parsed.data.category !== undefined) product.category = parsed.data.category;
    if (parsed.data.defaultRate !== undefined) product.defaultRate = parsed.data.defaultRate;
    if (parsed.data.gstPercent !== undefined) product.gstPercent = parsed.data.gstPercent;
    if (parsed.data.minStockLevel !== undefined) product.minStockLevel = parsed.data.minStockLevel;
    if (parsed.data.godownLocation !== undefined) product.godownLocation = parsed.data.godownLocation;
    if (parsed.data.isActive !== undefined) product.isActive = parsed.data.isActive;

    await product.save();

    return NextResponse.json({
      ok: true,
      data: {
        product: {
          id: product._id.toString(),
          sku: product.sku,
          name: product.name,
          isActive: product.isActive,
        },
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update product";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

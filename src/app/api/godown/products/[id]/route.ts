import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import Product from "@/models/Product";
import { getSingleProductStock, getProductReservationDetails } from "@/lib/stock";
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
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    await connectDB();

    const stockInfo = await getSingleProductStock(id);
    if (!stockInfo) {
      return NextResponse.json({ ok: false, error: "Product nahi mila" }, { status: 404 });
    }

    // DATA WALL: Reservation breakdown by party is ADMIN-ONLY
    let reservations: unknown[] = [];
    if (session.user.role === "admin") {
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
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "admin") {
      return NextResponse.json(
        { ok: false, error: "Sirf admin product update kar sakte hain" },
        { status: 403 }
      );
    }

    const { id } = await params;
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
      return NextResponse.json({ ok: false, error: "Product nahi mila" }, { status: 404 });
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

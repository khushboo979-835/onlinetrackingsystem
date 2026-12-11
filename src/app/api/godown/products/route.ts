import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Product from "@/models/Product";
import { getProductsStockSummary, recordStockMovement } from "@/lib/stock";
import { getSessionUser, unauthorizedResponse, notFoundResponse } from "@/lib/session";
import { extractIdempotencyKey, findIdempotentReplay, saveIdempotentResponse } from "@/lib/idempotency";
import { z } from "zod";

const createProductSchema = z.object({
  name: z.string().min(2, "Product name must be at least 2 characters").trim(),
  sku: z.string().min(2, "SKU is required").toUpperCase().trim(),
  size: z.string().optional(),
  hsn: z.string().trim().default("7308"),
  unit: z.enum(["NOS", "KG", "MTR", "SET", "SQM"]).default("NOS"),
  category: z.enum(["FINISHED", "RAW"]).default("FINISHED"),
  defaultRate: z.coerce.number().min(0).default(0),
  gstPercent: z.coerce.number().min(0).max(28).default(18),
  minStockLevel: z.coerce.number().min(0).default(0),
  openingStock: z.coerce.number().min(0).default(0),
  godownLocation: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    await connectDB();

    const searchParams = req.nextUrl.searchParams;
    const category = searchParams.get("category") || "ALL";
    const search = searchParams.get("search") || "";
    const lowStockOnly = searchParams.get("lowStockOnly") === "true";

    const summary = await getProductsStockSummary({
      category,
      search,
      lowStockOnly,
      activeOnly: true,
    });

    return NextResponse.json({
      ok: true,
      data: {
        products: summary,
        total: summary.length,
        lowStockCount: summary.filter((s) => s.isLowStock).length,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to fetch products";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    if (user.role !== "admin") {
      return notFoundResponse("Page or resource not found");
    }

    const body = await req.json();
    const idemKey = extractIdempotencyKey(req, body?.idempotencyKey);
    await connectDB();

    const replay = await findIdempotentReplay(idemKey, user.id, "CREATE_PRODUCT");
    if (replay) return replay;

    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
    }

    const existing = await Product.findOne({ sku: parsed.data.sku });
    if (existing) {
      return NextResponse.json(
        { ok: false, error: `SKU '${parsed.data.sku}' already exists` },
        { status: 409 }
      );
    }

    const product = new Product({
      name: parsed.data.name,
      sku: parsed.data.sku,
      size: parsed.data.size,
      hsn: parsed.data.hsn,
      unit: parsed.data.unit,
      category: parsed.data.category,
      defaultRate: parsed.data.defaultRate,
      gstPercent: parsed.data.gstPercent,
      minStockLevel: parsed.data.minStockLevel,
      openingStock: parsed.data.openingStock,
      godownLocation: parsed.data.godownLocation,
      isActive: true,
    });

    await product.save();

    // If opening stock is specified, record the OPENING stock movement atomically
    if (parsed.data.openingStock > 0) {
      await recordStockMovement({
        productId: product._id,
        type: "OPENING",
        qty: parsed.data.openingStock,
        byUserId: user.id,
        note: "Initial opening stock entered during product creation",
      });
    }

    const responsePayload = {
      ok: true,
      data: {
        product: {
          id: product._id.toString(),
          sku: product.sku,
          name: product.name,
          openingStock: product.openingStock,
        },
      },
    };

    await saveIdempotentResponse(idemKey, user.id, "CREATE_PRODUCT", 201, responsePayload);

    return NextResponse.json(responsePayload, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create product";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

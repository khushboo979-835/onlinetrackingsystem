import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import StockMovement from "@/models/StockMovement";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { recordStockMovement, getSingleProductStock } from "@/lib/stock";
import { extractIdempotencyKey, findIdempotentReplay, saveIdempotentResponse } from "@/lib/idempotency";
import mongoose from "mongoose";
import { z } from "zod";

const addStockSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  type: z.enum(["PURCHASE", "PRODUCTION", "RETURN", "OPENING"]).default("PURCHASE"),
  qty: z.coerce.number().positive("Quantity must be greater than 0"),
  note: z.string().trim().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    await connectDB();

    const searchParams = req.nextUrl.searchParams;
    const productId = searchParams.get("productId");
    const type = searchParams.get("type");
    const limit = Math.min(Number(searchParams.get("limit")) || 100, 500);

    const query: Record<string, unknown> = {};
    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      query.productId = new mongoose.Types.ObjectId(productId);
    }
    if (type && type !== "ALL") {
      query.type = type;
    }

    const movements = await StockMovement.find(query)
      .populate("productId", "sku name unit category")
      .populate("byUserId", "name role")
      .sort({ at: -1 })
      .limit(limit)
      .lean();

    const formatted = movements.map((m) => {
      const prod = m.productId as unknown as {
        _id: mongoose.Types.ObjectId;
        sku: string;
        name: string;
        unit: string;
        category: string;
      } | null;

      const byUser = m.byUserId as unknown as {
        _id: mongoose.Types.ObjectId;
        name: string;
        role: string;
      } | null;

      return {
        id: m._id.toString(),
        product: prod
          ? {
              id: prod._id.toString(),
              sku: prod.sku,
              name: prod.name,
              unit: prod.unit,
              category: prod.category,
            }
          : null,
        type: m.type,
        qty: m.qty,
        // Never leak order notes/references for other staff via stock screen
        note: user.role === "admin" || !m.orderId ? m.note : "Order stock movement",
        reason: m.reason,
        orderId: user.role === "admin" && m.orderId ? m.orderId.toString() : null,
        byUser: byUser ? { name: byUser.name, role: byUser.role } : null,
        at: m.at,
      };
    });

    return NextResponse.json({
      ok: true,
      data: {
        movements: formatted,
        count: formatted.length,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to fetch stock movements";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

// POST /api/godown/movements - Add stock entry (Purchase / Production / Return / Opening)
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const body = await req.json();
    const idemKey = extractIdempotencyKey(req, body?.idempotencyKey);
    await connectDB();

    const replay = await findIdempotentReplay(idemKey, user.id, "STOCK_IN");
    if (replay) return replay;

    const parsed = addStockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
    }

    const movement = await recordStockMovement({
      productId: parsed.data.productId,
      type: parsed.data.type,
      qty: parsed.data.qty,
      byUserId: user.id,
      note: parsed.data.note || `${parsed.data.type} entry`,
    });

    const updatedStock = await getSingleProductStock(parsed.data.productId);

    const responsePayload = {
      ok: true,
      data: {
        movementId: movement._id.toString(),
        stock: updatedStock,
      },
    };

    await saveIdempotentResponse(idemKey, user.id, "STOCK_IN", 201, responsePayload);

    return NextResponse.json(responsePayload, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to record stock movement";
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}

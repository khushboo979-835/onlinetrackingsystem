import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import StockMovement from "@/models/StockMovement";
import mongoose from "mongoose";

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const searchParams = req.nextUrl.searchParams;
    const productId = searchParams.get("productId");
    const type = searchParams.get("type");
    const limit = Math.min(Number(searchParams.get("limit")) || 100, 500);

    const query: Record<string, unknown> = {};
    if (productId) {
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

      const user = m.byUserId as unknown as {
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
        note: m.note,
        reason: m.reason,
        orderId: m.orderId ? m.orderId.toString() : null,
        byUser: user ? { name: user.name, role: user.role } : null,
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

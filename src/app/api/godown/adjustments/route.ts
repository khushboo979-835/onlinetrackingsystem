import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { recordStockMovement, getSingleProductStock } from "@/lib/stock";
import { z } from "zod";

const adjustmentSchema = z.object({
  productId: z.string().min(1, "Product zaroori hai"),
  type: z.enum(["ADJUSTMENT_IN", "ADJUSTMENT_OUT"], {
    message: "Adjustment type must be ADJUSTMENT_IN or ADJUSTMENT_OUT",
  }),
  qty: z.coerce.number().positive("Quantity 0 se badi honi chahiye"),
  reason: z.string().min(3, "Adjustment ka reason zaroori hai (min 3 characters)").trim(),
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    // Admin only rule from Section 3
    if (session.user.role !== "admin") {
      return NextResponse.json(
        { ok: false, error: "Stock adjustments sirf admin kar sakte hain" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = adjustmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
    }

    await connectDB();

    const movement = await recordStockMovement({
      productId: parsed.data.productId,
      type: parsed.data.type,
      qty: parsed.data.qty,
      byUserId: session.user.id,
      reason: parsed.data.reason,
      note: parsed.data.note,
    });

    const updatedStock = await getSingleProductStock(parsed.data.productId);

    return NextResponse.json({
      ok: true,
      data: {
        movementId: movement._id.toString(),
        stock: updatedStock,
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to record adjustment";
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}

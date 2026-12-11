import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { recordStockMovement, getSingleProductStock } from "@/lib/stock";
import { getSessionUser, unauthorizedResponse, notFoundResponse } from "@/lib/session";
import { extractIdempotencyKey, findIdempotentReplay, saveIdempotentResponse } from "@/lib/idempotency";
import { z } from "zod";

const adjustmentSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  type: z.enum(["ADJUSTMENT_IN", "ADJUSTMENT_OUT"], {
    message: "Adjustment type must be ADJUSTMENT_IN or ADJUSTMENT_OUT",
  }),
  qty: z.coerce.number().positive("Quantity must be greater than 0"),
  reason: z.string().min(3, "Adjustment reason is required (min 3 characters)").trim(),
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    // Admin only rule: staff receive 404
    if (user.role !== "admin") {
      return notFoundResponse("Page or resource not found");
    }

    const body = await req.json();
    const idemKey = extractIdempotencyKey(req, body?.idempotencyKey);
    await connectDB();

    const replay = await findIdempotentReplay(idemKey, user.id, "STOCK_ADJUSTMENT");
    if (replay) return replay;

    const parsed = adjustmentSchema.safeParse(body);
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
      reason: parsed.data.reason,
      note: parsed.data.note,
    });

    const updatedStock = await getSingleProductStock(parsed.data.productId);

    const responsePayload = {
      ok: true,
      data: {
        movementId: movement._id.toString(),
        stock: updatedStock,
      },
    };

    await saveIdempotentResponse(idemKey, user.id, "STOCK_ADJUSTMENT", 200, responsePayload);

    return NextResponse.json(responsePayload);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to record adjustment";
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}

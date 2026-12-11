import { NextRequest, NextResponse } from "next/server";
import { IdempotencyKey } from "@/models/IdempotencyKey";

export function extractIdempotencyKey(req: NextRequest, bodyKey?: unknown): string | null {
  const headerKey = req.headers.get("x-idempotency-key")?.trim();
  const key = headerKey || (typeof bodyKey === "string" ? bodyKey.trim() : "");
  if (!key || key.length < 8 || key.length > 128) return null;
  return key;
}

export async function findIdempotentReplay(
  rawKey: string | null,
  userId: string,
  scope: string
): Promise<NextResponse | null> {
  if (!rawKey) return null;
  const scopedKey = `${scope}:${userId}:${rawKey}`;
  const existing = await IdempotencyKey.findOne({ key: scopedKey }).lean();
  if (!existing) return null;
  return NextResponse.json(existing.body, { status: existing.statusCode || 200 });
}

export async function saveIdempotentResponse(
  rawKey: string | null,
  userId: string,
  scope: string,
  statusCode: number,
  body: Record<string, unknown>
): Promise<void> {
  if (!rawKey) return;
  const scopedKey = `${scope}:${userId}:${rawKey}`;
  try {
    await IdempotencyKey.create({
      key: scopedKey,
      userId,
      scope,
      statusCode,
      body,
    });
  } catch (err: unknown) {
    // Ignore duplicate key race if two identical requests finish concurrently
    if (!(err && typeof err === "object" && "code" in err && (err as { code: number }).code === 11000)) {
      console.warn("[IDEMPOTENCY_SAVE_WARN]", err);
    }
  }
}

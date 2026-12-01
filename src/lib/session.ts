import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import type { ScopeUser } from "@/lib/scope";

export async function getSessionUser(): Promise<ScopeUser | null> {
  const session = await auth();
  if (!session?.user?.id) {
    return null;
  }

  return {
    id: session.user.id,
    role: (session.user.role as "admin" | "staff") || "staff",
    name: session.user.name,
    email: session.user.email,
  };
}

export async function requireUser(): Promise<ScopeUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return user;
}

export async function requireAdmin(): Promise<ScopeUser> {
  const user = await requireUser();
  if (user.role !== "admin") {
    throw new Error("FORBIDDEN");
  }
  return user;
}

export function unauthorizedResponse() {
  return NextResponse.json(
    { ok: false, error: { code: "UNAUTHORIZED", message: "Please sign in" } },
    { status: 401 }
  );
}

export function forbiddenResponse() {
  return NextResponse.json(
    { ok: false, error: { code: "FORBIDDEN", message: "You do not have permission for this action" } },
    { status: 403 }
  );
}

export function notFoundResponse(message = "Record not found") {
  return NextResponse.json(
    { ok: false, error: { code: "NOT_FOUND", message } },
    { status: 404 }
  );
}

export function badRequestResponse(message: string) {
  return NextResponse.json(
    { ok: false, error: { code: "BAD_REQUEST", message } },
    { status: 400 }
  );
}

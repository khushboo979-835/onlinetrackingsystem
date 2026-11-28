import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import mongoose from "mongoose";

export const dynamic = "force-dynamic";

// GET /api/health - Public health check endpoint for monitoring & uptime
export async function GET() {
  try {
    await connectDB();
    const isConnected = mongoose.connection.readyState === 1;

    return NextResponse.json(
      {
        ok: true,
        status: isConnected ? "UP" : "DEGRADED",
        database: isConnected ? "connected" : "connecting",
        timestamp: new Date().toISOString(),
      },
      { status: isConnected ? 200 : 503 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        status: "DOWN",
        database: "disconnected",
        error: (err as Error)?.message || "Database connection failure",
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}

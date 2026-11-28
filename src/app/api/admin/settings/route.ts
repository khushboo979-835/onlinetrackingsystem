import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Settings, getOrInitializeSettings } from "@/models/Settings";
import { Activity } from "@/models/Activity";
import { getSessionUser, unauthorizedResponse, notFoundResponse } from "@/lib/session";
import { updateSettingsSchema } from "@/lib/validators/settings";

export const dynamic = "force-dynamic";

// GET /api/admin/settings
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    await connectDB();
    const settings = await getOrInitializeSettings();

    return NextResponse.json({ ok: true, data: settings });
  } catch (error) {
    console.error("GET /api/admin/settings error:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to fetch settings" } },
      { status: 500 }
    );
  }
}

// PUT /api/admin/settings
export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    // Data wall rule: Admin only. Non-admin receives 404
    if (user.role !== "admin") {
      return notFoundResponse();
    }

    const body = await req.json();
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    await connectDB();
    let settings = await Settings.findOne();
    const previous = settings ? settings.toObject() : {};

    if (!settings) {
      settings = new Settings(parsed.data);
    } else {
      Object.assign(settings, parsed.data);
    }

    await settings.save();

    // Log Activity
    await Activity.create({
      ownerId: user.id,
      entity: "SETTINGS",
      action: "UPDATE",
      from: previous,
      to: settings.toObject(),
      byUserId: user.id,
      at: new Date(),
    });

    return NextResponse.json({ ok: true, data: settings });
  } catch (error) {
    console.error("PUT /api/admin/settings error:", error);
    return NextResponse.json(
      { ok: false, error: { code: "SERVER_ERROR", message: "Failed to update settings" } },
      { status: 500 }
    );
  }
}

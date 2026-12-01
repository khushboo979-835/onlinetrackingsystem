import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { Settings } from "@/models/Settings";
import { ScanLog } from "@/models/ScanLog";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ScanRequestSchema = z.object({
  fileUrl: z.string().url("Valid file URL is required"),
  mimeType: z.string().optional().default("image/jpeg"),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorizedResponse();

    const body = await req.json();
    const parsed = ScanRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: { code: "VALIDATION_ERROR", details: parsed.error.format() } },
        { status: 400 }
      );
    }

    const { fileUrl, mimeType } = parsed.data;

    await connectDB();

    // 1. Check user daily limit from settings
    const settings = await Settings.findOne().lean();
    const dailyLimit = settings?.scanDailyLimitPerUser || 30;

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);

    const countToday = await ScanLog.countDocuments({
      userId: user.id,
      status: "SUCCESS",
      at: { $gte: todayStart },
    });

    if (countToday >= dailyLimit) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message: `Your daily scan limit (${dailyLimit}) has been reached. Please try again tomorrow or contact Admin to increase the limit.`,
          },
        },
        { status: 429 }
      );
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    const model = process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-20241022";

    // 2. Perform Extraction via Anthropic Claude or Mock fallback if API key is not yet set
    if (!apiKey) {
      // Graceful fallback for local development without paid Anthropic key
      const mockResult = {
        partyName: "ABC Infracon Pvt Ltd",
        gstin: "07AAAAA0000A1Z5",
        documentNo: "PO-2026-994",
        address: "Plot 45, Okhla Phase 3, New Delhi - 110020",
        items: [
          {
            description: "Shuttering Plate 900x600 mm (2.5mm MS)",
            size: "900x600 mm",
            hsn: "7308",
            qty: 250,
            unit: "NOS",
            rate: 450,
          },
          {
            description: "Prop Jack 2m to 3.5m Heavy Duty",
            size: "2.0m - 3.5m",
            hsn: "7308",
            qty: 100,
            unit: "NOS",
            rate: 850,
          },
        ],
      };

      await ScanLog.create({
        userId: user.id,
        status: "SUCCESS",
        fileUrl,
        tokens: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        at: new Date(),
      });

      return NextResponse.json({
        ok: true,
        data: {
          ...mockResult,
          isMock: true,
          dailyUsage: { used: countToday + 1, limit: dailyLimit },
        },
      });
    }

    const anthropic = new Anthropic({ apiKey });

    // Fetch the file as base64 if it's an image or PDF
    let base64Data = "";
    let mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "application/pdf" = "image/jpeg";

    try {
      const fileRes = await fetch(fileUrl);
      const arrayBuffer = await fileRes.arrayBuffer();
      base64Data = Buffer.from(arrayBuffer).toString("base64");
      if (mimeType.includes("png")) mediaType = "image/png";
      else if (mimeType.includes("pdf")) mediaType = "application/pdf";
      else if (mimeType.includes("webp")) mediaType = "image/webp";
    } catch (fetchErr) {
      console.error("Failed to fetch file from Cloudinary URL:", fetchErr);
      await ScanLog.create({
        userId: user.id,
        status: "FAILED",
        fileUrl,
        errorMessage: "Failed to download file from Cloudinary URL",
        at: new Date(),
      });
      return NextResponse.json(
        { ok: false, error: { code: "FETCH_ERROR", message: "Failed to download file for scanning" } },
        { status: 400 }
      );
    }

    const response = await anthropic.messages.create({
      model,
      max_tokens: 2000,
      system: `You are an expert OCR & document extraction specialist for an Indian steel and shuttering manufacturing business.
Analyze the provided document (Purchase Order, Challan, Quotation, or Handwritten Order) and extract:
1. partyName: Company / Buyer name
2. gstin: 15-character Indian GSTIN if present
3. documentNo: PO Number / Reference No
4. address: Buyer address if present
5. items: Array of line items with:
   - description (e.g. Shuttering Plate, Prop Jack, Column Box, Tie Rod)
   - size (e.g. 900x600, 2m, 3m, 40mm)
   - hsn (HSN code like 7308 if mentioned)
   - qty (number)
   - unit (NOS, KG, MTR, SET, SQM)
   - rate (unit price in INR, default 0 if missing)

Respond ONLY with a valid JSON object matching this schema, without markdown fences:
{
  "partyName": string,
  "gstin": string,
  "documentNo": string,
  "address": string,
  "items": [
    {
      "description": string,
      "size": string,
      "hsn": string,
      "qty": number,
      "unit": string,
      "rate": number
    }
  ]
}`,
      messages: [
        {
          role: "user",
          content: [
            (mediaType === "application/pdf"
              ? {
                  type: "document",
                  source: {
                    type: "base64",
                    media_type: mediaType,
                    data: base64Data,
                  },
                }
              : {
                  type: "image",
                  source: {
                    type: "base64",
                    media_type: mediaType,
                    data: base64Data,
                  },
                }) as unknown as Anthropic.Messages.ImageBlockParam,
            {
              type: "text",
              text: "Extract all order details and line items into the specified JSON format.",
            },
          ],
        },
      ],
    });

    // Parse the output
    const textBlock = response.content.find((c) => c.type === "text");
    const rawText = textBlock ? textBlock.text : "{}";
    let extractedData = {};
    try {
      const cleanJson = rawText.replace(/```json/gi, "").replace(/```/g, "").trim();
      extractedData = JSON.parse(cleanJson);
    } catch {
      console.error("Failed to parse Claude JSON response:", rawText);
    }

    await ScanLog.create({
      userId: user.id,
      status: "SUCCESS",
      fileUrl,
      tokens: {
        promptTokens: response.usage.input_tokens,
        completionTokens: response.usage.output_tokens,
        totalTokens: response.usage.input_tokens + response.usage.output_tokens,
      },
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: {
        ...extractedData,
        dailyUsage: { used: countToday + 1, limit: dailyLimit },
      },
    });
  } catch (err: unknown) {
    console.error("Scan API error:", err);
    return NextResponse.json(
      { ok: false, error: { code: "SCAN_FAILED", message: (err as Error)?.message || "Failed to scan document" } },
      { status: 500 }
    );
  }
}

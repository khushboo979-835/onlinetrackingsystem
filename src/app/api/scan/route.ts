import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getSessionUser, unauthorizedResponse } from "@/lib/session";
import { ownerScope } from "@/lib/scope";
import { Settings } from "@/models/Settings";
import { ScanLog } from "@/models/ScanLog";
import { Customer } from "@/models/Customer";
import { Product } from "@/models/Product";
import {
  ExtractedDocumentSchema,
  ExtractedDocument,
  verifyExtractedTotals,
  matchPartyCandidates,
  matchProductCandidates,
  estimatePdfPageCount,
} from "@/lib/scan";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const ScanRequestSchema = z.object({
  fileUrl: z.string().url("Valid file URL is required"),
  mimeType: z.string().optional().default("image/jpeg"),
});

function getIstDayStart(date = new Date()): Date {
  const istString = date.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
  const istNow = new Date(istString);
  // Convert IST midnight back to UTC epoch offset (IST = UTC+05:30)
  const utcYear = istNow.getFullYear();
  const utcMonth = istNow.getMonth();
  const utcDay = istNow.getDate();
  const midnightIstAsUtc = Date.UTC(utcYear, utcMonth, utcDay, 0, 0, 0, 0);
  return new Date(midnightIstAsUtc - 5.5 * 60 * 60 * 1000);
}

const SYSTEM_PROMPT = `You are a strict, accurate OCR and document extraction engine for an Indian steel & shuttering manufacturing company.
Extract ONLY what is clearly printed or handwritten on the document (support Hindi, English, Hinglish, and handwritten notes).
Rules:
1. NEVER invent, guess, or fabricate values. Return null for any unreadable or missing field.
2. Output MUST be strictly valid JSON matching this exact structure (no markdown code fences):
{
  "documentType": "PO" | "QUOTATION" | "CHALLAN" | "ESTIMATE" | null,
  "documentNo": string | null,
  "documentDate": "YYYY-MM-DD" | string | null,
  "party": {
    "name": string | null,
    "gstin": string | null,
    "phone": string | null,
    "email": string | null,
    "address": string | null,
    "city": string | null,
    "state": string | null,
    "pincode": string | null
  },
  "items": [
    {
      "description": string,
      "size": string | null,
      "hsn": string | null,
      "qty": number | null,
      "unit": "NOS" | "KG" | "MTR" | "SET" | "SQM" | string | null,
      "rate": number | null,
      "gstPercent": number | null,
      "amount": number | null,
      "confidence": number
    }
  ],
  "subtotal": number | null,
  "taxTotal": number | null,
  "freight": number | null,
  "grandTotal": number | null,
  "terms": string | null,
  "notes": string | null,
  "confidence": {
    "documentNo": number,
    "partyName": number,
    "partyGstin": number,
    "partyPhone": number,
    "items": number,
    "totals": number
  },
  "warnings": [string]
}`;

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

    // 1. Check user daily scan limit from Settings (in IST)
    const settings = await Settings.findOne().lean();
    const dailyLimit = settings?.scanDailyLimitPerUser || 30;
    const todayStart = getIstDayStart();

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
            message: `Your daily scan limit (${dailyLimit}) has been reached. Try again tomorrow or ask Admin to adjust Settings.`,
          },
        },
        { status: 429 }
      );
    }

    const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
    const geminiModel = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const anthropicApiKey = process.env.ANTHROPIC_API_KEY?.trim();
    const anthropicModel = process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-sonnet-20241022";

    if (!geminiApiKey && !anthropicApiKey) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "SCANNER_NOT_CONFIGURED",
            message:
              "AI document scanner is not configured on the server (missing GEMINI_API_KEY or ANTHROPIC_API_KEY). You can still enter the order manually alongside your document.",
            allowManualFallback: true,
          },
        },
        { status: 503 }
      );
    }

    // 2. Fetch uploaded document from Cloudinary & validate size / PDF pages
    let base64Data = "";
    let mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "application/pdf" = "image/jpeg";

    try {
      const fileRes = await fetch(fileUrl);
      if (!fileRes.ok) {
        throw new Error(`HTTP ${fileRes.status}`);
      }
      const arrayBuffer = await fileRes.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      if (buffer.byteLength > 10 * 1024 * 1024) {
        return NextResponse.json(
          { ok: false, error: { code: "FILE_TOO_LARGE", message: "Document exceeds 10MB limit." } },
          { status: 400 }
        );
      }

      if (mimeType.includes("pdf") || fileUrl.toLowerCase().endsWith(".pdf")) {
        mediaType = "application/pdf";
        const pages = estimatePdfPageCount(buffer);
        if (pages > 5) {
          return NextResponse.json(
            {
              ok: false,
              error: {
                code: "TOO_MANY_PAGES",
                message: `PDF has ${pages} pages (maximum 5 pages allowed per scan).`,
              },
            },
            { status: 400 }
          );
        }
      } else if (mimeType.includes("png")) {
        mediaType = "image/png";
      } else if (mimeType.includes("webp")) {
        mediaType = "image/webp";
      } else if (mimeType.includes("gif")) {
        mediaType = "image/gif";
      }

      base64Data = buffer.toString("base64");
    } catch (fetchErr) {
      console.error("Failed to fetch document from Cloudinary:", fetchErr);
      await ScanLog.create({
        userId: user.id,
        status: "FAILED",
        fileUrl,
        errorMessage: "Failed to download uploaded file",
        at: new Date(),
      });
      return NextResponse.json(
        { ok: false, error: { code: "FETCH_ERROR", message: "Failed to read uploaded file." } },
        { status: 400 }
      );
    }

    // 3. Call AI provider (prefer free/configured GEMINI_API_KEY, otherwise Anthropic Claude)
    let extractedDoc: ExtractedDocument | null = null;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let lastError = "Failed to extract structured data";

    const parseExtractionText = (rawText: string): { doc?: ExtractedDocument; err?: string } => {
      const cleanJson = rawText.replace(/```json/gi, "").replace(/```/g, "").trim();
      try {
        const parsedJson: unknown = JSON.parse(cleanJson);
        const zodResult = ExtractedDocumentSchema.safeParse(parsedJson);
        if (zodResult.success) {
          return { doc: zodResult.data };
        }
        return { err: zodResult.error.issues[0]?.message || "Schema mismatch" };
      } catch {
        return { err: "Invalid JSON from AI scanner" };
      }
    };

    if (geminiApiKey) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`;

      for (let attempt = 0; attempt < 2; attempt++) {
        const promptText =
          attempt === 0
            ? "Extract all party details, items, taxes, totals, and confidence scores as valid JSON."
            : "Previous output was invalid JSON. Return ONLY valid raw JSON matching the exact schema without markdown fences.";

        const geminiRes = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiApiKey,
          },
          body: JSON.stringify({
            system_instruction: {
              parts: [{ text: SYSTEM_PROMPT }],
            },
            contents: [
              {
                role: "user",
                parts: [
                  {
                    inline_data: {
                      mime_type: mediaType,
                      data: base64Data,
                    },
                  },
                  { text: promptText },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.1,
            },
          }),
        });

        if (!geminiRes.ok) {
          let apiMessage = `Gemini API error (${geminiRes.status})`;
          try {
            const errJson = (await geminiRes.json()) as { error?: { message?: string } };
            if (errJson?.error?.message) {
              apiMessage = errJson.error.message;
            }
          } catch {
            // Keep HTTP status fallback
          }
          lastError = apiMessage;
          if (geminiRes.status === 401 || geminiRes.status === 403 || geminiRes.status === 429) {
            break;
          }
          continue;
        }

        const geminiData = (await geminiRes.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{ text?: string }>;
            };
          }>;
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
          };
        };

        totalInputTokens += geminiData.usageMetadata?.promptTokenCount || 0;
        totalOutputTokens += geminiData.usageMetadata?.candidatesTokenCount || 0;

        const rawText = (geminiData.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || "")
          .join("");
        const result = parseExtractionText(rawText);
        if (result.doc) {
          extractedDoc = result.doc;
          break;
        }
        if (result.err) lastError = result.err;
      }
    } else if (anthropicApiKey) {
      const anthropic = new Anthropic({ apiKey: anthropicApiKey });

      for (let attempt = 0; attempt < 2; attempt++) {
        const promptText =
          attempt === 0
            ? "Extract all party details, items, taxes, totals, and confidence scores as valid JSON."
            : "Previous output was invalid JSON. Return ONLY valid raw JSON matching the exact schema without markdown fences.";

        const response = await anthropic.messages.create({
          model: anthropicModel,
          max_tokens: 2500,
          system: SYSTEM_PROMPT,
          messages: [
            {
              role: "user",
              content: [
                (mediaType === "application/pdf"
                  ? {
                      type: "document",
                      source: { type: "base64", media_type: mediaType, data: base64Data },
                    }
                  : {
                      type: "image",
                      source: { type: "base64", media_type: mediaType, data: base64Data },
                    }) as unknown as Anthropic.Messages.ImageBlockParam,
                { type: "text", text: promptText },
              ],
            },
          ],
        });

        totalInputTokens += response.usage?.input_tokens || 0;
        totalOutputTokens += response.usage?.output_tokens || 0;

        const textBlock = response.content.find((c) => c.type === "text");
        const rawText = textBlock?.text || "";
        const result = parseExtractionText(rawText);
        if (result.doc) {
          extractedDoc = result.doc;
          break;
        }
        if (result.err) lastError = result.err;
      }
    }

    if (!extractedDoc) {
      await ScanLog.create({
        userId: user.id,
        status: "FAILED",
        fileUrl,
        tokens: {
          promptTokens: totalInputTokens,
          completionTokens: totalOutputTokens,
          totalTokens: totalInputTokens + totalOutputTokens,
        },
        errorMessage: lastError,
        at: new Date(),
      });

      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "EXTRACTION_FAILED",
            message: "Could not reliably read document text. Use the manual entry form beside the preview.",
            allowManualFallback: true,
          },
        },
        { status: 422 }
      );
    }

    // 4. Totals audit + Party matching (within ownerScope) + Product matching (top 3 per item)
    const totalsAudit = verifyExtractedTotals(extractedDoc);

    const [customers, products] = await Promise.all([
      Customer.find({ ...ownerScope(user), isActive: true }, "name phone whatsapp gstin city state").lean(),
      Product.find({ isActive: true }, "sku name size hsn unit defaultRate gstPercent").lean(),
    ]);

    const partyCandidates = matchPartyCandidates(extractedDoc.party, customers);
    const itemsWithMatches = extractedDoc.items.map((item, index) => {
      const productCandidates = matchProductCandidates(item.description, item.size, products);
      const mismatch = totalsAudit.itemMismatches.find((m) => m.index === index);
      return {
        ...item,
        productCandidates,
        mismatch: mismatch || null,
      };
    });

    await ScanLog.create({
      userId: user.id,
      status: "SUCCESS",
      fileUrl,
      tokens: {
        promptTokens: totalInputTokens,
        completionTokens: totalOutputTokens,
        totalTokens: totalInputTokens + totalOutputTokens,
      },
      at: new Date(),
    });

    return NextResponse.json({
      ok: true,
      data: {
        ...extractedDoc,
        items: itemsWithMatches,
        warnings: totalsAudit.warnings,
        computedSubtotal: totalsAudit.computedSubtotal,
        computedGrandTotal: totalsAudit.computedGrandTotal,
        partyCandidates,
        dailyUsage: { used: countToday + 1, limit: dailyLimit },
      },
    });
  } catch (err: unknown) {
    console.error("Scan API error:", err);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "SCAN_FAILED",
          message: err instanceof Error ? err.message : "Failed to scan document",
          allowManualFallback: true,
        },
      },
      { status: 500 }
    );
  }
}

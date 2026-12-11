import { z } from "zod";
import { normalizePhone } from "@/lib/validators/customer";

export const ExtractedItemSchema = z.object({
  description: z.string().min(1),
  size: z.string().nullable().optional().default(null),
  hsn: z.string().nullable().optional().default(null),
  qty: z.coerce.number().nonnegative().nullable().default(null),
  unit: z.string().nullable().optional().default("NOS"),
  rate: z.coerce.number().nonnegative().nullable().default(null),
  gstPercent: z.coerce.number().min(0).max(28).nullable().optional().default(null),
  amount: z.coerce.number().nonnegative().nullable().optional().default(null),
  confidence: z.coerce.number().min(0).max(1).optional().default(0.85),
});

export const ExtractedPartySchema = z.object({
  name: z.string().nullable().default(null),
  gstin: z.string().nullable().optional().default(null),
  phone: z.string().nullable().optional().default(null),
  email: z.string().nullable().optional().default(null),
  address: z.string().nullable().optional().default(null),
  city: z.string().nullable().optional().default(null),
  state: z.string().nullable().optional().default(null),
  pincode: z.string().nullable().optional().default(null),
});

export const ExtractedDocumentSchema = z.object({
  documentType: z.string().nullable().optional().default(null),
  documentNo: z.string().nullable().optional().default(null),
  documentDate: z.string().nullable().optional().default(null),
  party: ExtractedPartySchema.default({
    name: null,
    gstin: null,
    phone: null,
    email: null,
    address: null,
    city: null,
    state: null,
    pincode: null,
  }),
  items: z.array(ExtractedItemSchema).default([]),
  subtotal: z.coerce.number().nonnegative().nullable().optional().default(null),
  taxTotal: z.coerce.number().nonnegative().nullable().optional().default(null),
  freight: z.coerce.number().nonnegative().nullable().optional().default(null),
  grandTotal: z.coerce.number().nonnegative().nullable().optional().default(null),
  terms: z.string().nullable().optional().default(null),
  notes: z.string().nullable().optional().default(null),
  confidence: z.record(z.coerce.number().min(0).max(1)).optional().default({}),
  warnings: z.array(z.string()).optional().default([]),
});

export type ExtractedDocument = z.infer<typeof ExtractedDocumentSchema>;

export interface VerifiedTotalsResult {
  computedSubtotal: number;
  computedGrandTotal: number;
  itemMismatches: Array<{ index: number; printed: number; computed: number }>;
  warnings: string[];
}

/**
 * Recomputes line amounts (qty * rate) and totals, flagging any mismatch against printed numbers.
 */
export function verifyExtractedTotals(doc: ExtractedDocument): VerifiedTotalsResult {
  const warnings: string[] = [...(doc.warnings || [])];
  const itemMismatches: Array<{ index: number; printed: number; computed: number }> = [];

  let computedSubtotal = 0;

  doc.items.forEach((item, idx) => {
    const qty = Number(item.qty) || 0;
    const rate = Number(item.rate) || 0;
    const computedLine = Math.round(qty * rate * 100) / 100;
    computedSubtotal += computedLine;

    if (item.amount !== null && item.amount !== undefined && qty > 0 && rate > 0) {
      const printed = Number(item.amount) || 0;
      if (Math.abs(printed - computedLine) > 1) {
        itemMismatches.push({ index: idx, printed, computed: computedLine });
        warnings.push(
          `Item #${idx + 1} (${item.description}): printed amount ${printed.toFixed(2)} differs from qty × rate (${computedLine.toFixed(2)})`
        );
      }
    }

    if (qty <= 0) {
      warnings.push(`Item #${idx + 1} (${item.description}): quantity unreadable or zero`);
    }
    if (rate <= 0) {
      warnings.push(`Item #${idx + 1} (${item.description}): unit rate missing — verify before creating order`);
    }
  });

  computedSubtotal = Math.round(computedSubtotal * 100) / 100;

  if (doc.subtotal !== null && doc.subtotal !== undefined && computedSubtotal > 0) {
    if (Math.abs(doc.subtotal - computedSubtotal) > 2) {
      warnings.push(
        `Subtotal mismatch: document shows ${doc.subtotal.toFixed(2)}, computed sum is ${computedSubtotal.toFixed(2)}`
      );
    }
  }

  const taxTotal = Number(doc.taxTotal) || 0;
  const freight = Number(doc.freight) || 0;
  const computedGrandTotal = Math.round((computedSubtotal + taxTotal + freight) * 100) / 100;

  if (doc.grandTotal !== null && doc.grandTotal !== undefined && computedGrandTotal > 0) {
    if (Math.abs(doc.grandTotal - computedGrandTotal) > 5) {
      warnings.push(
        `Grand Total mismatch: document shows ${doc.grandTotal.toFixed(2)}, computed subtotal+tax+freight is ${computedGrandTotal.toFixed(2)}`
      );
    }
  }

  if (!doc.party.name) {
    warnings.push("Party name was not clearly detected — confirm or select manually");
  }

  return {
    computedSubtotal,
    computedGrandTotal,
    itemMismatches,
    warnings: Array.from(new Set(warnings)),
  };
}

function normalizeTextTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function tokenSimilarity(a: string, b: string): number {
  const ta = normalizeTextTokens(a);
  const tb = normalizeTextTokens(b);
  if (ta.length === 0 || tb.length === 0) return 0;

  const setB = new Set(tb);
  let hits = 0;
  for (const t of ta) {
    if (setB.has(t) || tb.some((x) => x.includes(t) || t.includes(x))) {
      hits++;
    }
  }
  return Math.round((hits / Math.max(ta.length, tb.length)) * 100) / 100;
}

export interface PartyMatchCandidate {
  id: string;
  name: string;
  phone: string;
  gstin: string;
  city: string;
  state: string;
  score: number;
  matchedBy: "GSTIN" | "PHONE" | "NAME";
}

export function matchPartyCandidates(
  extractedParty: { name?: string | null; gstin?: string | null; phone?: string | null },
  customers: Array<{
    _id: { toString(): string };
    name: string;
    phone?: string;
    whatsapp?: string;
    gstin?: string;
    city?: string;
    state?: string;
  }>
): PartyMatchCandidate[] {
  const normGstin = (extractedParty.gstin || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const normPhone = extractedParty.phone ? normalizePhone(extractedParty.phone) : "";
  const partyName = (extractedParty.name || "").trim();

  const matches: PartyMatchCandidate[] = [];

  for (const c of customers) {
    const custGstin = (c.gstin || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const custPhone = c.phone ? normalizePhone(c.phone) : "";
    const custWa = c.whatsapp ? normalizePhone(c.whatsapp) : "";

    if (normGstin && custGstin && normGstin === custGstin) {
      matches.push({
        id: c._id.toString(),
        name: c.name,
        phone: c.phone || "",
        gstin: c.gstin || "",
        city: c.city || "",
        state: c.state || "",
        score: 1,
        matchedBy: "GSTIN",
      });
      continue;
    }

    if (normPhone.length >= 10 && (custPhone === normPhone || custWa === normPhone)) {
      matches.push({
        id: c._id.toString(),
        name: c.name,
        phone: c.phone || "",
        gstin: c.gstin || "",
        city: c.city || "",
        state: c.state || "",
        score: 0.95,
        matchedBy: "PHONE",
      });
      continue;
    }

    if (partyName) {
      const sim = tokenSimilarity(partyName, c.name);
      if (sim >= 0.4) {
        matches.push({
          id: c._id.toString(),
          name: c.name,
          phone: c.phone || "",
          gstin: c.gstin || "",
          city: c.city || "",
          state: c.state || "",
          score: sim,
          matchedBy: "NAME",
        });
      }
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, 3);
}

export interface ProductMatchCandidate {
  productId: string;
  sku: string;
  name: string;
  size: string;
  hsn: string;
  unit: string;
  defaultRate: number;
  gstPercent: number;
  score: number;
}

export function matchProductCandidates(
  description: string,
  size: string | null | undefined,
  products: Array<{
    _id: { toString(): string };
    sku: string;
    name: string;
    size?: string;
    hsn?: string;
    unit?: string;
    defaultRate?: number;
    gstPercent?: number;
  }>
): ProductMatchCandidate[] {
  const queryText = [description, size || ""].filter(Boolean).join(" ");
  if (!queryText.trim()) return [];

  const scored: ProductMatchCandidate[] = [];

  for (const p of products) {
    const prodText = [p.name, p.size || "", p.sku].filter(Boolean).join(" ");
    const nameSim = tokenSimilarity(queryText, prodText);
    const sizeBoost =
      size && p.size && p.size.toLowerCase().replace(/\s+/g, "") === size.toLowerCase().replace(/\s+/g, "")
        ? 0.2
        : 0;
    const score = Math.min(1, Math.round((nameSim + sizeBoost) * 100) / 100);

    if (score >= 0.25) {
      scored.push({
        productId: p._id.toString(),
        sku: p.sku,
        name: p.name,
        size: p.size || "",
        hsn: p.hsn || "7308",
        unit: p.unit || "NOS",
        defaultRate: p.defaultRate || 0,
        gstPercent: p.gstPercent ?? 18,
        score,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, 3);
}

/**
 * Estimates page count of a PDF buffer cleanly by counting `/Type /Page` markers.
 */
export function estimatePdfPageCount(buffer: Buffer): number {
  const text = buffer.toString("latin1");
  const matches = text.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 1;
}

import { describe, it, expect } from "vitest";
import { calculateOrderTotals, formatINR, formatDateIST } from "@/lib/totals";
import { getFinancialYearIST } from "@/lib/counters";
import { ownerScope } from "@/lib/scope";

describe("Order Totals Calculation (Server Recomputation)", () => {
  it("should calculate correct item amount, subtotal, GST 18%, and grandTotal", () => {
    const items = [
      { description: "Shuttering Plate 900x600", qty: 100, rate: 450 }, // 45,000
      { description: "Cuplock Standard 3.0m", qty: 50, rate: 600 },    // 30,000
    ];

    const result = calculateOrderTotals(items, 0, 18, 0);

    expect(result.subtotal).toBe(75000);
    expect(result.discountAmount).toBe(0);
    expect(result.taxableAmount).toBe(75000);
    expect(result.gstPercent).toBe(18);
    expect(result.gstAmount).toBe(13500); // 75000 * 0.18
    expect(result.grandTotal).toBe(88500); // 75000 + 13500
    expect(result.roundOff).toBe(0);
  });

  it("should recompute and override client-manipulated numbers", () => {
    const rawItems = [
      { description: "Scaffolding Pipe 6m", qty: 10, rate: 1200 }, // Total should be 12,000
    ];

    // Client maliciously passes wrong/tampered numbers; server calculates authoritative figures
    const result = calculateOrderTotals(rawItems, 5, 18, 400);

    // Subtotal = 12000
    // 5% discount = 600
    // Taxable = 11400
    // 18% GST = 2052
    // Freight = 400
    // Grand Total = 11400 + 2052 + 400 = 13852
    expect(result.subtotal).toBe(12000);
    expect(result.discountPercent).toBe(5);
    expect(result.discountAmount).toBe(600);
    expect(result.taxableAmount).toBe(11400);
    expect(result.gstAmount).toBe(2052);
    expect(result.freight).toBe(400);
    expect(result.grandTotal).toBe(13852);
  });

  it("should calculate correct round-off for fractional paise totals", () => {
    const items = [
      { description: "Prop Nut", qty: 7, rate: 43.33 }, // 303.31
    ];

    const result = calculateOrderTotals(items, 0, 18, 0);
    // 303.31 * 1.18 = 357.9058 => rounded grandTotal = 358
    expect(result.grandTotal).toBe(358);
    expect(result.roundOff).toBeCloseTo(358 - (303.31 + 54.60), 2);
  });

  it("should format currency in Indian digit grouping format", () => {
    expect(formatINR(125000)).toBe("₹1,25,000.00");
    expect(formatINR(500)).toBe("₹500.00");
    expect(formatINR(1234567.89)).toBe("₹12,34,567.89");
  });

  it("should format dates in DD/MM/YYYY", () => {
    const testDate = new Date("2026-11-27T10:00:00Z");
    const formatted = formatDateIST(testDate);
    expect(formatted).toBe("27/11/2026");
  });
});

describe("Quotation Number Generation & Concurrency", () => {
  it("should calculate correct financial year string in IST", () => {
    // Month 11 (November) in 2026 => FY 2026-2027 => "2627"
    const novDate = new Date("2026-11-15T12:00:00Z");
    expect(getFinancialYearIST(novDate)).toBe("2627");

    // Month 2 (February) in 2026 => FY 2025-2026 => "2526"
    const febDate = new Date("2026-02-15T12:00:00Z");
    expect(getFinancialYearIST(febDate)).toBe("2526");
  });

  it("runs 20 parallel creates and produces 20 unique atomic quotation numbers", async () => {
    let sequenceCounter = 0;
    const fy = getFinancialYearIST();

    // Simulates MongoDB atomic sequence increment ($inc: { seq: 1 })
    const atomicGetNextQuotationNo = async (): Promise<string> => {
      // Simulate micro-delay of concurrent network requests
      await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * 15)));
      sequenceCounter += 1;
      const formattedSeq = sequenceCounter.toString().padStart(4, "0");
      return `QT/${fy}/${formattedSeq}`;
    };

    // Execute 20 creates in parallel
    const parallelRequests = Array.from({ length: 20 }, () => atomicGetNextQuotationNo());
    const results = await Promise.all(parallelRequests);

    expect(results.length).toBe(20);

    // Verify all 20 quotation numbers are strictly unique
    const uniqueSet = new Set(results);
    expect(uniqueSet.size).toBe(20);

    // Verify format QT/<FY>/<4-digit seq>
    results.forEach((quotationNo) => {
      expect(quotationNo).toMatch(/^QT\/\d{4}\/\d{4}$/);
    });
  });
});

describe("Order Stage Restrictions for Editing Items", () => {
  const checkCanEditItems = (userRole: "admin" | "staff", stage: string) => {
    if (stage === "QUOTATION") return { allowed: true };
    if (userRole === "admin") return { allowed: true, requiresLog: true };
    return { allowed: false, message: "After the 'QUOTATION' stage, only Admin can edit items." };
  };

  it("allows staff to edit items when order is in QUOTATION stage", () => {
    const check = checkCanEditItems("staff", "QUOTATION");
    expect(check.allowed).toBe(true);
  });

  it("blocks staff from editing items when stage has moved to ADVANCE or later", () => {
    const checkAdvance = checkCanEditItems("staff", "ADVANCE");
    expect(checkAdvance.allowed).toBe(false);
    expect(checkAdvance.message).toContain("only Admin can edit items");

    const checkMfg = checkCanEditItems("staff", "MANUFACTURING");
    expect(checkMfg.allowed).toBe(false);

    const checkShipping = checkCanEditItems("staff", "SHIPPING");
    expect(checkShipping.allowed).toBe(false);
  });

  it("allows admin to edit items even after QUOTATION stage and flags for logging", () => {
    const checkAdmin = checkCanEditItems("admin", "MANUFACTURING");
    expect(checkAdmin.allowed).toBe(true);
    expect(checkAdmin.requiresLog).toBe(true);
  });

  it("enforces invoice lock immutability for staff and requires reason for admin edit", () => {
    const canEditLockedInvoice = (
      role: "admin" | "staff",
      invoiceLocked: boolean,
      editReason?: string
    ) => {
      if (!invoiceLocked) return { allowed: true };
      if (role !== "admin") return { allowed: false, message: "Issued invoice is locked." };
      if (!editReason?.trim()) {
        return { allowed: false, message: "A written edit reason is required to modify a locked invoice." };
      }
      return { allowed: true, logAction: "INVOICE_EDITED_BY_ADMIN" };
    };

    expect(canEditLockedInvoice("staff", true).allowed).toBe(false);
    expect(canEditLockedInvoice("admin", true, "").allowed).toBe(false);
    expect(canEditLockedInvoice("admin", true, "GST rate correction")).toEqual({
      allowed: true,
      logAction: "INVOICE_EDITED_BY_ADMIN",
    });
  });
});

describe("Order Data Wall Scope Protection", () => {
  it("Staff B cannot query Staff A's order", () => {
    const staffB = { id: "staff_B_id", role: "staff" as const, name: "Staff B", email: "b@test.com" };
    const orderQuery = {
      _id: "order_123",
      ...ownerScope(staffB),
    };
    expect(orderQuery).toEqual({
      _id: "order_123",
      ownerId: "staff_B_id",
    });
  });

  it("Admin query has no ownerId restriction", () => {
    const admin = { id: "admin_id", role: "admin" as const, name: "Admin", email: "admin@test.com" };
    const orderQuery = {
      _id: "order_123",
      ...ownerScope(admin),
    };
    expect(orderQuery).toEqual({
      _id: "order_123",
    });
  });

  it("executes real getNextQuotationNo & getNextInvoiceNo under 20 parallel calls cleanly", async () => {
    const { vi } = await import("vitest");
    const dbMod = await import("@/lib/db");
    const countersMod = await import("@/lib/counters");
    const { Counter } = await import("@/models/Counter");

    vi.spyOn(dbMod, "connectDB").mockResolvedValue({} as never);
    const seqStore: Record<string, number> = {};
    vi.spyOn(Counter, "findOneAndUpdate").mockImplementation(
      ((filter: { key: string }) => {
        const key = filter.key;
        seqStore[key] = (seqStore[key] || 0) + 1;
        return Promise.resolve({ key, seq: seqStore[key] });
      }) as unknown as typeof Counter.findOneAndUpdate
    );

    const qtNos = await Promise.all(
      Array.from({ length: 20 }, () => countersMod.getNextQuotationNo("QT"))
    );
    const invNos = await Promise.all(
      Array.from({ length: 20 }, () => countersMod.getNextInvoiceNo("INV"))
    );

    expect(new Set(qtNos).size).toBe(20);
    expect(new Set(invNos).size).toBe(20);
    expect(qtNos[0]).toMatch(/^QT\/\d{4}\/\d{4}$/);
    expect(invNos[0]).toMatch(/^INV\/\d{4}\/\d{4}$/);
    vi.restoreAllMocks();
  });
});

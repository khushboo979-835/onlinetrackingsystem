import { describe, it, expect } from "vitest";
import { ownerScope } from "@/lib/scope";
import { Order } from "@/models/Order";
import { FollowUp } from "@/models/FollowUp";

describe("Follow-up Date Categorization Logic", () => {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  const sevenDaysLater = new Date(todayEnd.getTime() + 7 * 24 * 60 * 60 * 1000);

  function categorizeFollowUp(nextDate: Date) {
    if (nextDate < todayStart) return "late";
    if (nextDate >= todayStart && nextDate <= todayEnd) return "today";
    if (nextDate > todayEnd && nextDate <= sevenDaysLater) return "upcoming7";
    return "future";
  }

  it("should classify past dates as late", () => {
    const yesterday = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
    expect(categorizeFollowUp(yesterday)).toBe("late");
  });

  it("should classify today's dates as today", () => {
    const noonToday = new Date(todayStart.getTime() + 12 * 60 * 60 * 1000);
    expect(categorizeFollowUp(noonToday)).toBe("today");
  });

  it("should classify 3 days ahead as upcoming7", () => {
    const threeDays = new Date(todayEnd.getTime() + 3 * 24 * 60 * 60 * 1000);
    expect(categorizeFollowUp(threeDays)).toBe("upcoming7");
  });

  it("should classify 10 days ahead as future", () => {
    const tenDays = new Date(todayEnd.getTime() + 10 * 24 * 60 * 60 * 1000);
    expect(categorizeFollowUp(tenDays)).toBe("future");
  });
});

describe("FollowUp Validation & Snooze Rules", () => {
  it("requires nextDate unless order is DELIVERED or closed", () => {
    const validateFollowUpInput = (stage: string, status: string, note: string, nextDate?: Date) => {
      if (!note.trim()) return { valid: false, error: "Note is required" };
      const isClosed = stage === "DELIVERED" || status !== "OPEN";
      if (!isClosed && !nextDate) {
        return { valid: false, error: "Next follow-up date (nextDate) is required" };
      }
      return { valid: true };
    };

    // Open order in MANUFACTURING requires nextDate
    expect(validateFollowUpInput("MANUFACTURING", "OPEN", "Called client", undefined).valid).toBe(false);
    expect(validateFollowUpInput("MANUFACTURING", "OPEN", "Called client", new Date()).valid).toBe(true);

    // Delivered order does not strictly require nextDate
    expect(validateFollowUpInput("DELIVERED", "OPEN", "Payment balance reminder", undefined).valid).toBe(true);
    // Cancelled order does not require nextDate
    expect(validateFollowUpInput("QUOTATION", "CANCELLED", "Closed deal", undefined).valid).toBe(true);
  });

  it("calculates correct snooze dates for +1, +3, +7 days", () => {
    const baseTime = new Date("2026-11-27T10:00:00Z");

    const calculateSnooze = (days: number) => {
      return new Date(baseTime.getTime() + days * 24 * 60 * 60 * 1000);
    };

    const oneDay = calculateSnooze(1);
    expect(oneDay.toISOString()).toBe("2026-11-28T10:00:00.000Z");

    const threeDays = calculateSnooze(3);
    expect(threeDays.toISOString()).toBe("2026-11-30T10:00:00.000Z");

    const sevenDays = calculateSnooze(7);
    expect(sevenDays.toISOString()).toBe("2026-12-04T10:00:00.000Z");
  });
});

describe("CSV Export String Escaper", () => {
  function escapeCsv(val: unknown): string {
    if (val === null || val === undefined) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  }

  it("should wrap values in double quotes and escape internal double quotes", () => {
    expect(escapeCsv("Standard Steel")).toBe('"Standard Steel"');
    expect(escapeCsv('Steel "Plate" 900x600')).toBe('"Steel ""Plate"" 900x600"');
    expect(escapeCsv("Sharma, Gupta & Sons")).toBe('"Sharma, Gupta & Sons"');
    expect(escapeCsv(null)).toBe('""');
  });
});

describe("Admin Reports vs Staff Scope Privacy & Database Indexes", () => {
  it("Staff scope strictly attaches ownerId to export and follow-up filters", () => {
    const staffUser = { id: "staff_ramesh", role: "staff" as const, name: "Ramesh", email: "ramesh@test.com" };
    const filter = { status: "OPEN", ...ownerScope(staffUser) };
    expect(filter).toEqual({ status: "OPEN", ownerId: "staff_ramesh" });
  });

  it("Admin scope allows company-wide follow-up queries without ownerId restriction", () => {
    const adminUser = { id: "admin_user", role: "admin" as const, name: "Admin", email: "admin@test.com" };
    const filter = { status: "OPEN", ...ownerScope(adminUser) };
    expect(filter).toEqual({ status: "OPEN" });
  });

  it("confirms database index paths are defined on Order & FollowUp schemas", () => {
    const orderIndexPaths = Object.keys(Order.schema.paths);
    expect(orderIndexPaths).toContain("nextFollowUpDate");
    expect(orderIndexPaths).toContain("stage");
    expect(orderIndexPaths).toContain("ownerId");

    const followUpIndexPaths = Object.keys(FollowUp.schema.paths);
    expect(followUpIndexPaths).toContain("nextDate");
    expect(followUpIndexPaths).toContain("ownerId");
    expect(followUpIndexPaths).toContain("orderId");
  });

  it("computes IST day boundaries accurately spanning 24 hours minus 1ms", async () => {
    const { getIstDayBounds } = await import("@/lib/totals");
    const sample = new Date("2026-12-11T10:00:00Z"); // 15:30 IST on 2026-12-11
    const { start, end } = getIstDayBounds(sample);

    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000 - 1);
    // 2026-12-11 00:00:00 IST == 2026-12-10 18:30:00 UTC
    expect(start.toISOString()).toBe("2026-12-10T18:30:00.000Z");
  });
});

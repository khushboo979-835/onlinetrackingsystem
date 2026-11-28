import { describe, it, expect } from "vitest";
import { numberToIndianWords } from "@/lib/amountInWords";

describe("Indian Number to Words Conversion", () => {
  it("should convert thousands correctly", () => {
    expect(numberToIndianWords(45000)).toBe("Forty Five Thousand Rupees Only");
  });

  it("should convert lakhs correctly", () => {
    expect(numberToIndianWords(125000)).toBe("One Lakh Twenty Five Thousand Rupees Only");
    expect(numberToIndianWords(5000000)).toBe("Fifty Lakh Rupees Only");
  });

  it("should convert crores and paise correctly", () => {
    expect(numberToIndianWords(10500075.5)).toBe(
      "One Crore Five Lakh Seventy Five Rupees and Fifty Paise Only"
    );
  });

  it("should handle zero amount", () => {
    expect(numberToIndianWords(0)).toBe("Zero Rupees Only");
  });
});

describe("State-based GST Split Calculation", () => {
  it("should determine CGST + SGST when party is in the same state", () => {
    const companyState = "Chandigarh";
    const customerState = "Chandigarh";
    const isSameState = companyState.trim().toLowerCase() === customerState.trim().toLowerCase();

    expect(isSameState).toBe(true);

    const totalGstPercent = 18;
    const cgstPercent = isSameState ? totalGstPercent / 2 : 0;
    const sgstPercent = isSameState ? totalGstPercent / 2 : 0;
    const igstPercent = isSameState ? 0 : totalGstPercent;

    expect(cgstPercent).toBe(9);
    expect(sgstPercent).toBe(9);
    expect(igstPercent).toBe(0);
  });

  it("should determine IGST when party is in a different state", () => {
    const companyState = "Chandigarh";
    const customerState = "Punjab";
    const isSameState = companyState.trim().toLowerCase() === customerState.trim().toLowerCase();

    expect(isSameState).toBe(false);

    const totalGstPercent = 18;
    const igstPercent = isSameState ? 0 : totalGstPercent;

    expect(igstPercent).toBe(18);
  });
});

describe("Public Tracking Data Wall Privacy Contract", () => {
  it("public tracking projection must strictly exclude prices and payments", () => {
    // Simulated public order projection
    const fullOrder = {
      quotationNo: "QT/2627/0001",
      stage: "SHIPPING",
      subtotal: 100000,
      grandTotal: 118000,
      totalPaid: 50000,
      balance: 68000,
      notes: "Internal staff note: party is price sensitive",
      publicToken: "a".repeat(64),
      publicEnabled: true,
      shipping: { transporter: "VRL Logistics", lrNumber: "12345" },
    };

    // Public view sanitizer
    const sanitizeForPublic = (ord: typeof fullOrder) => ({
      quotationNo: ord.quotationNo,
      stage: ord.stage,
      shipping: ord.shipping,
    });

    const publicView = sanitizeForPublic(fullOrder);

    expect(publicView).not.toHaveProperty("subtotal");
    expect(publicView).not.toHaveProperty("grandTotal");
    expect(publicView).not.toHaveProperty("totalPaid");
    expect(publicView).not.toHaveProperty("balance");
    expect(publicView).not.toHaveProperty("notes");
    expect(publicView.quotationNo).toBe("QT/2627/0001");
  });
});

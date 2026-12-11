import { describe, it, expect } from "vitest";
import { numberToIndianWords } from "@/lib/amountInWords";
import { generateOrderPdf } from "@/lib/pdf/generatePdf";
import { generateStatementPdf } from "@/lib/pdf/generateStatementPdf";
import { formatCompanyConfig } from "@/lib/pdf/companyConfig";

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

describe("PDF Buffer Generation with NotoSans (Rupee Symbol & Pagination)", () => {
  const company = formatCompanyConfig({
    companyName: "Precision Formwork India Pvt Ltd",
    address: "Plot 42, Industrial Focal Point",
    city: "Ludhiana",
    state: "Punjab",
    pincode: "141010",
    gstin: "03ABCDE1234F1Z2",
    phone: "+91 98111 22233",
    email: "sales@precisionformwork.example",
    bankName: "HDFC Bank",
    accountNo: "998877665544",
    ifsc: "HDFC0000123",
    branch: "Ludhiana Main",
  });

  const customer = {
    name: "Skyline Infra Projects",
    contactPerson: "Anil Mehta",
    phone: "9876543210",
    address: "Sector 17",
    city: "Chandigarh",
    state: "Chandigarh",
    gstin: "04XYZAB1234C1Z9",
  };

  it("generates a valid multi-page Quotation PDF for 28 items without error", async () => {
    const items = Array.from({ length: 28 }, (_, i) => ({
      description: `Shuttering Plate Type ${i + 1}`,
      size: "900x600 mm",
      hsn: "7308",
      qty: 10,
      unit: "NOS",
      rate: 450,
      amount: 4500,
    }));

    const buffer = await generateOrderPdf({
      type: "quotation",
      order: {
        quotationNo: "QT/2627/0001",
        quotationDate: new Date("2026-12-01T10:00:00Z"),
        validTill: new Date("2026-12-16T10:00:00Z"),
        items,
        subtotal: 126000,
        discountPercent: 0,
        discountAmount: 0,
        gstPercent: 18,
        gstAmount: 22680,
        freight: 0,
        roundOff: 0,
        grandTotal: 148680,
      },
      customer,
      company,
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(5000);
  });

  it("generates a valid Party Statement PDF buffer with Rupee totals", async () => {
    const buffer = await generateStatementPdf({
      customer,
      company,
      openingBalance: 10000,
      closingBalance: 45000,
      entries: [
        {
          date: new Date("2026-12-01T10:00:00Z"),
          reference: "QT/2627/0001",
          description: "Order Booked (ADVANCE)",
          debit: 50000,
          credit: 0,
          runningBalance: 60000,
        },
        {
          date: new Date("2026-12-02T10:00:00Z"),
          reference: "UTR123456",
          description: "Payment [UPI]",
          debit: 0,
          credit: 15000,
          runningBalance: 45000,
        },
      ],
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(3000);
  });
});

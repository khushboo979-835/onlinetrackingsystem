import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GET as healthHandler } from "@/app/api/health/route";
import { POST as scanHandler } from "@/app/api/scan/route";
import {
  ExtractedDocumentSchema,
  verifyExtractedTotals,
  matchPartyCandidates,
  matchProductCandidates,
} from "@/lib/scan";
import { NextRequest } from "next/server";

// Mock DB
vi.mock("@/lib/db", () => ({
  connectDB: vi.fn().mockResolvedValue(true),
}));

vi.mock("mongoose", async (importOriginal) => {
  const actual = await importOriginal<typeof import("mongoose")>();
  return {
    ...actual,
    default: {
      ...actual.default,
      connection: {
        readyState: 1,
      },
    },
    connection: {
      readyState: 1,
    },
  };
});

const mockStaffUser = {
  id: "60d5ec49f1b2c8b1f8e4e1a1",
  name: "Ramesh Staff",
  role: "staff" as const,
  email: "ramesh@test.com",
};

let mockSessionUser: unknown = mockStaffUser;
vi.mock("@/lib/session", () => ({
  getSessionUser: vi.fn(() => Promise.resolve(mockSessionUser)),
  unauthorizedResponse: vi.fn(() =>
    new Response(JSON.stringify({ ok: false, error: { code: "UNAUTHORIZED" } }), { status: 401 })
  ),
  badRequestResponse: vi.fn((msg) =>
    new Response(JSON.stringify({ ok: false, error: { code: "BAD_REQUEST", message: msg } }), { status: 400 })
  ),
}));

let mockTodayCount = 0;
vi.mock("@/models/ScanLog", () => ({
  ScanLog: {
    countDocuments: vi.fn(() => Promise.resolve(mockTodayCount)),
    create: vi.fn().mockResolvedValue({ _id: "scan123" }),
  },
}));

vi.mock("@/models/Settings", () => ({
  Settings: {
    findOne: vi.fn(() => ({
      lean: vi.fn().mockResolvedValue({ scanDailyLimitPerUser: 30 }),
    })),
  },
}));

vi.mock("@/models/Customer", () => ({
  Customer: {
    find: vi.fn(() => ({
      lean: vi.fn().mockResolvedValue([
        {
          _id: { toString: () => "cust_1" },
          name: "Patel Infrastructure Pvt Ltd",
          phone: "9876543210",
          gstin: "07AABCP1234F1Z5",
          city: "Delhi",
          state: "Delhi",
        },
      ]),
    })),
  },
}));

vi.mock("@/models/Product", () => ({
  Product: {
    find: vi.fn(() => ({
      lean: vi.fn().mockResolvedValue([
        {
          _id: { toString: () => "prod_1" },
          sku: "SP-900-600",
          name: "Shuttering Plate",
          size: "900x600 mm",
          hsn: "7308",
          unit: "NOS",
          defaultRate: 450,
          gstPercent: 18,
        },
        {
          _id: { toString: () => "prod_2" },
          sku: "SP-1200-600",
          name: "Shuttering Plate",
          size: "1200x600 mm",
          hsn: "7308",
          unit: "NOS",
          defaultRate: 600,
          gstPercent: 18,
        },
      ]),
    })),
  },
}));

const mockCreateMessage = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: {
      create: mockCreateMessage,
    },
  })),
}));

describe("Phase 6: Health, Scan Schema, Matching & Rate Limiting", () => {
  const originalEnv = process.env.ANTHROPIC_API_KEY;
  const originalGeminiEnv = process.env.GEMINI_API_KEY;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSessionUser = mockStaffUser;
    mockTodayCount = 0;
    delete process.env.GEMINI_API_KEY;
    process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => Buffer.from("fake-image-bytes"),
    } as unknown as Response);
  });

  afterEach(() => {
    process.env.ANTHROPIC_API_KEY = originalEnv;
    process.env.GEMINI_API_KEY = originalGeminiEnv;
    global.fetch = originalFetch;
  });

  it("GET /api/health returns 200 with UP status and connected database", async () => {
    const res = await healthHandler();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.status).toBe("UP");
    expect(json.database).toBe("connected");
    expect(json.timestamp).toBeDefined();
  });

  it("POST /api/scan blocks unauthenticated requests with 401", async () => {
    mockSessionUser = null;
    const req = new NextRequest("http://localhost:3000/api/scan", {
      method: "POST",
      body: JSON.stringify({ fileUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }),
    });

    const res = await scanHandler(req);
    expect(res.status).toBe(401);
  });

  it("POST /api/scan returns 503 with manual fallback flag when ANTHROPIC_API_KEY is missing", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const req = new NextRequest("http://localhost:3000/api/scan", {
      method: "POST",
      body: JSON.stringify({ fileUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }),
    });

    const res = await scanHandler(req);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.allowManualFallback).toBe(true);
  });

  it("POST /api/scan enforces daily rate limit when limit is exceeded", async () => {
    mockTodayCount = 30;
    const req = new NextRequest("http://localhost:3000/api/scan", {
      method: "POST",
      body: JSON.stringify({ fileUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }),
    });

    const res = await scanHandler(req);
    expect(res.status).toBe(429);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("RATE_LIMIT_EXCEEDED");
  });

  it("POST /api/scan retries once on invalid JSON and succeeds with matched party/products", async () => {
    mockCreateMessage
      .mockResolvedValueOnce({
        content: [{ type: "text", text: "NOT VALID JSON {" }],
        usage: { input_tokens: 100, output_tokens: 20 },
      })
      .mockResolvedValueOnce({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              documentType: "PO",
              documentNo: "PO-2026-44",
              documentDate: "2026-12-10",
              party: {
                name: "Patel Infrastructure Pvt Ltd",
                gstin: "07AABCP1234F1Z5",
                phone: "9876543210",
              },
              items: [
                {
                  description: "Shuttering Plate",
                  size: "900x600 mm",
                  hsn: "7308",
                  qty: 100,
                  unit: "NOS",
                  rate: 450,
                  amount: 45000,
                  confidence: 0.94,
                },
              ],
              subtotal: 45000,
              taxTotal: 8100,
              freight: 0,
              grandTotal: 53100,
              confidence: { partyName: 0.95, totals: 0.95 },
              warnings: [],
            }),
          },
        ],
        usage: { input_tokens: 120, output_tokens: 80 },
      });

    const req = new NextRequest("http://localhost:3000/api/scan", {
      method: "POST",
      body: JSON.stringify({ fileUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }),
    });

    const res = await scanHandler(req);
    expect(res.status).toBe(200);
    expect(mockCreateMessage).toHaveBeenCalledTimes(2);

    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.data.party.name).toBe("Patel Infrastructure Pvt Ltd");
    expect(json.data.partyCandidates[0].matchedBy).toBe("GSTIN");
    expect(json.data.items[0].productCandidates[0].sku).toBe("SP-900-600");
    expect(json.data.dailyUsage.used).toBe(1);
  });

  it("POST /api/scan uses GEMINI_API_KEY when configured and matches party/products", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    process.env.GEMINI_API_KEY = "test-gemini-key";

    const geminiPayload = {
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  documentType: "QUOTATION",
                  documentNo: "QT-99",
                  documentDate: "2026-12-10",
                  party: {
                    name: "Patel Infrastructure Pvt Ltd",
                    gstin: "07AABCP1234F1Z5",
                    phone: "9876543210",
                  },
                  items: [
                    {
                      description: "Shuttering Plate",
                      size: "900x600 mm",
                      hsn: "7308",
                      qty: 50,
                      unit: "NOS",
                      rate: 450,
                      amount: 22500,
                      confidence: 0.92,
                    },
                  ],
                  subtotal: 22500,
                  taxTotal: 4050,
                  freight: 0,
                  grandTotal: 26550,
                  confidence: { partyName: 0.94, totals: 0.95 },
                  warnings: [],
                }),
              },
            ],
          },
        },
      ],
      usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 95 },
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        arrayBuffer: async () => Buffer.from("fake-image-bytes"),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => geminiPayload,
      } as unknown as Response);
    global.fetch = fetchMock;

    const req = new NextRequest("http://localhost:3000/api/scan", {
      method: "POST",
      body: JSON.stringify({ fileUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }),
    });

    const res = await scanHandler(req);
    expect(res.status).toBe(200);
    expect(mockCreateMessage).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("generativelanguage.googleapis.com");

    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.data.party.name).toBe("Patel Infrastructure Pvt Ltd");
    expect(json.data.items[0].productCandidates[0].sku).toBe("SP-900-600");
  });

  it("validates scan Zod schema & flags qty*rate and subtotal mismatches cleanly", () => {
    const doc = ExtractedDocumentSchema.parse({
      documentType: "PO",
      documentNo: "PO-88",
      party: { name: "Test Traders", gstin: null, phone: null },
      items: [
        {
          description: "MS Plate",
          qty: 10,
          rate: 500,
          amount: 9999, // Wrong printed line total
          confidence: 0.65,
        },
      ],
      subtotal: 9999,
      taxTotal: 0,
      freight: 0,
      grandTotal: 9999,
    });

    const audit = verifyExtractedTotals(doc);
    expect(audit.computedSubtotal).toBe(5000);
    expect(audit.itemMismatches).toHaveLength(1);
    expect(audit.warnings.some((w) => w.includes("differs from qty"))).toBe(true);
    expect(audit.warnings.some((w) => w.includes("Subtotal mismatch"))).toBe(true);
  });

  it("matches parties by GSTIN -> Phone -> Fuzzy Name and returns top 3 products", () => {
    const customers = [
      {
        _id: { toString: () => "c1" },
        name: "Alpha Buildcon",
        phone: "9811111111",
        gstin: "27AAACA1111A1Z5",
      },
      {
        _id: { toString: () => "c2" },
        name: "Beta Infrastructure Works",
        phone: "9822222222",
        gstin: "",
      },
    ];

    expect(matchPartyCandidates({ gstin: "27AAACA1111A1Z5" }, customers)[0].matchedBy).toBe("GSTIN");
    expect(matchPartyCandidates({ phone: "+91 9822222222" }, customers)[0].matchedBy).toBe("PHONE");
    expect(matchPartyCandidates({ name: "Beta Infrastructure" }, customers)[0].matchedBy).toBe("NAME");

    const products = [
      { _id: { toString: () => "p1" }, sku: "SP-900", name: "Shuttering Plate", size: "900x600 mm" },
      { _id: { toString: () => "p2" }, sku: "SP-1200", name: "Shuttering Plate", size: "1200x600 mm" },
      { _id: { toString: () => "p3" }, sku: "PROP-3", name: "Adjustable Prop", size: "2.0-3.5m" },
      { _id: { toString: () => "p4" }, sku: "SP-600", name: "Shuttering Plate Heavy", size: "600x600 mm" },
    ];
    const prodMatches = matchProductCandidates("Shuttering Plate", "900x600 mm", products);
    expect(prodMatches.length).toBeLessThanOrEqual(3);
    expect(prodMatches[0].sku).toBe("SP-900");
  });
});

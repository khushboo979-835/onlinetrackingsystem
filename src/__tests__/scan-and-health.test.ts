import { describe, it, expect, vi } from "vitest";
import { GET as healthHandler } from "@/app/api/health/route";
import { POST as scanHandler } from "@/app/api/scan/route";
import { NextRequest } from "next/server";

// Mock dependencies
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
  role: "staff",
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

describe("Phase 6: Health & PO Document Scan API", () => {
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
    mockSessionUser = mockStaffUser;
  });

  it("POST /api/scan enforces daily rate limit when limit is exceeded", async () => {
    mockTodayCount = 30; // limit is 30
    const req = new NextRequest("http://localhost:3000/api/scan", {
      method: "POST",
      body: JSON.stringify({ fileUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }),
    });

    const res = await scanHandler(req);
    expect(res.status).toBe(429);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("RATE_LIMIT_EXCEEDED");
    mockTodayCount = 0;
  });

  it("POST /api/scan extracts party and items successfully within daily limit", async () => {
    mockTodayCount = 5;
    const req = new NextRequest("http://localhost:3000/api/scan", {
      method: "POST",
      body: JSON.stringify({ fileUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }),
    });

    const res = await scanHandler(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.data.partyName).toBeDefined();
    expect(Array.isArray(json.data.items)).toBe(true);
    expect(json.data.items.length).toBeGreaterThan(0);
    expect(json.data.dailyUsage.used).toBe(6);
    expect(json.data.dailyUsage.limit).toBe(30);
  });
});

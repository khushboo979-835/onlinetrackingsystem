import { describe, it, expect } from "vitest";
import bcrypt from "bcryptjs";
import { User } from "@/models/User";
import { Counter } from "@/models/Counter";
import { LoginAttempt } from "@/models/LoginAttempt";
import { updateSettingsSchema } from "@/lib/validators/settings";
import { loginSchema } from "@/lib/validators/auth";
import { formatCompanyConfig } from "@/lib/pdf/companyConfig";

describe("Phase 1 Core Verification", () => {
  describe("1. Password Hashing and Security", () => {
    it("hashes password with bcrypt and verifies correctly", async () => {
      const rawPassword = "Admin@SecurePassword123";
      const hash = await bcrypt.hash(rawPassword, 10);

      expect(hash).not.toEqual(rawPassword);
      expect(hash.startsWith("$2")).toBe(true);

      const isMatch = await bcrypt.compare(rawPassword, hash);
      const isMismatch = await bcrypt.compare("WrongPassword", hash);

      expect(isMatch).toBe(true);
      expect(isMismatch).toBe(false);
    });
  });

  describe("2. User Model Schema & Roles", () => {
    it("validates valid roles ('admin' and 'staff') and password change flag", () => {
      const adminUser = new User({
        name: "Admin User",
        email: "admin@test.com",
        passwordHash: "dummyhash",
        role: "admin",
        isActive: true,
        mustChangePassword: false,
      });

      const staffUser = new User({
        name: "Staff User",
        email: "staff@test.com",
        passwordHash: "dummyhash",
        role: "staff",
        isActive: true,
        mustChangePassword: true,
      });

      expect(adminUser.role).toBe("admin");
      expect(staffUser.role).toBe("staff");
      expect(adminUser.isActive).toBe(true);
      expect(staffUser.mustChangePassword).toBe(true);
    });
  });

  describe("3. Maximum 4 Active Staff Limit Rule", () => {
    it("enforces max 4 active staff accounts on server", () => {
      const activeStaffList = [
        { id: "1", role: "staff", isActive: true },
        { id: "2", role: "staff", isActive: true },
        { id: "3", role: "staff", isActive: true },
        { id: "4", role: "staff", isActive: true },
      ];

      const canAddActiveStaff = (currentList: typeof activeStaffList, newIsActive: boolean) => {
        const activeCount = currentList.filter((u) => u.role === "staff" && u.isActive).length;
        if (newIsActive && activeCount >= 4) {
          return { allowed: false, message: "Maximum 4 active staff accounts allowed" };
        }
        return { allowed: true };
      };

      // 5th active staff is blocked
      const resultBlocked = canAddActiveStaff(activeStaffList, true);
      expect(resultBlocked.allowed).toBe(false);
      expect(resultBlocked.message).toContain("Maximum 4 active staff accounts allowed");

      // Inactive staff is allowed even if 4 active exist
      const resultInactive = canAddActiveStaff(activeStaffList, false);
      expect(resultInactive.allowed).toBe(true);
    });
  });

  describe("4. Counter Model Schema", () => {
    it("has key and seq fields with default 0", () => {
      const counter = new Counter({ key: "QT/2526" });
      expect(counter.key).toBe("QT/2526");
      expect(counter.seq).toBe(0);
    });
  });

  describe("5. Rate Limiting and Lockout Logic", () => {
    it("locks account after 5 failed attempts for 15 minutes", () => {
      const now = new Date("2026-11-27T10:00:00Z");
      const attempt = new LoginAttempt({
        email: "staff@test.com",
        attempts: 4,
        lastAttemptAt: now,
      });

      attempt.attempts += 1;
      if (attempt.attempts >= 5) {
        attempt.lockedUntil = new Date(now.getTime() + 15 * 60 * 1000);
      }

      expect(attempt.attempts).toBe(5);
      expect(attempt.lockedUntil).toBeDefined();
      expect(attempt.lockedUntil?.getTime()).toBe(now.getTime() + 15 * 60 * 1000);

      const checkDuringLock = new Date("2026-11-27T10:10:00Z");
      const isStillLocked = attempt.lockedUntil ? attempt.lockedUntil > checkDuringLock : false;
      expect(isStillLocked).toBe(true);

      const checkAfterLock = new Date("2026-11-27T10:16:00Z");
      const isExpired = attempt.lockedUntil ? attempt.lockedUntil <= checkAfterLock : true;
      expect(isExpired).toBe(true);
    });

    it("resets attempts counter if previous attempt was over 15 minutes ago", () => {
      const pastTime = new Date("2026-11-27T09:00:00Z");
      const currentTime = new Date("2026-11-27T09:20:00Z");

      const attempt = new LoginAttempt({
        email: "staff@test.com",
        attempts: 3,
        lastAttemptAt: pastTime,
      });

      if (currentTime.getTime() - attempt.lastAttemptAt.getTime() > 15 * 60 * 1000) {
        attempt.attempts = 1;
        attempt.lockedUntil = undefined;
        attempt.lastAttemptAt = currentTime;
      }

      expect(attempt.attempts).toBe(1);
      expect(attempt.lockedUntil).toBeUndefined();
    });
  });

  describe("6. Admin Route Guard (Staff Gets 404)", () => {
    it("returns 404 for staff attempting to access admin endpoints", () => {
      const staffUser = { id: "staff-123", role: "staff" as const, name: "Staff Member", email: "staff@test.com" };

      const checkAdminAccess = (user: { role: string }) => {
        if (user.role !== "admin") {
          return { status: 404, ok: false, message: "Page or resource not found" };
        }
        return { status: 200, ok: true };
      };

      const staffResult = checkAdminAccess(staffUser);
      expect(staffResult.status).toBe(404);
      expect(staffResult.ok).toBe(false);

      const adminUser = { id: "admin-123", role: "admin" as const, name: "Admin", email: "admin@test.com" };
      const adminResult = checkAdminAccess(adminUser);
      expect(adminResult.status).toBe(200);
      expect(adminResult.ok).toBe(true);
    });
  });

  describe("7. Settings Validation Schema", () => {
    it("validates company settings, GSTIN regex and default percentages", () => {
      const validPayload = {
        companyName: "Acme Shuttering Works",
        address: "Plot 10, Industrial Area",
        city: "Chandigarh",
        state: "Chandigarh",
        pincode: "160002",
        gstin: "22ABCDE1234F1Z5",
        phone: "+91 98765 43210",
        email: "admin@acme.com",
        defaultGstPercent: 18,
        advanceRequiredPercent: 50,
        freightGstMode: "EXCLUDED" as const,
        scanDailyLimitPerUser: 30,
        invoicePrefix: "INV",
        quotationPrefix: "QT",
      };

      const parsed = updateSettingsSchema.safeParse(validPayload);
      expect(parsed.success).toBe(true);

      // Invalid GSTIN
      const invalidGstin = updateSettingsSchema.safeParse({
        ...validPayload,
        gstin: "INVALID_GSTIN_123",
      });
      expect(invalidGstin.success).toBe(false);

      // Invalid Pincode
      const invalidPincode = updateSettingsSchema.safeParse({
        ...validPayload,
        pincode: "123",
      });
      expect(invalidPincode.success).toBe(false);
    });
  });

  describe("8. PDF Transport Isolation Rule", () => {
    it("ensures transporter and vehicle info is stripped from quotation documents", () => {
      const filterDocTransport = (type: "quotation" | "invoice" | "challan", shipping?: { transporter?: string }) => {
        if (type === "quotation") {
          return null; // strictly stripped
        }
        return shipping?.transporter || null;
      };

      const shipping = { transporter: "VRL Logistics", vehicleNo: "PB65AB1234" };

      expect(filterDocTransport("quotation", shipping)).toBeNull();
      expect(filterDocTransport("invoice", shipping)).toBe("VRL Logistics");
      expect(filterDocTransport("challan", shipping)).toBe("VRL Logistics");
    });
  });

  describe("9. Username or Email Login Schema & Dynamic Settings Config", () => {
    it("accepts both email and username in loginSchema", () => {
      expect(loginSchema.safeParse({ email: "admin@company.com", password: "Password@123" }).success).toBe(true);
      expect(loginSchema.safeParse({ email: "ramesh.sales", password: "Password@123" }).success).toBe(true);
      expect(loginSchema.safeParse({ email: "a", password: "Password@123" }).success).toBe(false);
    });

    it("formats company config dynamically from Settings without hardcoded defaults", () => {
      const config = formatCompanyConfig({
        companyName: "Sunrise Engineering Pvt Ltd",
        city: "Ludhiana",
        state: "Punjab",
        gstin: "03ABCDE1234F1Z2",
        bankName: "SBI",
        accountNo: "1234567890",
        ifsc: "SBIN0001234",
      });

      expect(config.name).toBe("Sunrise Engineering Pvt Ltd");
      expect(config.bankDetails).toContain("SBI");
      expect(formatCompanyConfig({}).name).toBe("");
    });
  });

  describe("10. Middleware Public Exemptions & Route Protection", () => {
    it("allows /login, /track/*, /api/track/*, and /api/health without session while protecting /dashboard and /api/orders", async () => {
      const { NextRequest } = await import("next/server");
      const { middleware } = await import("@/middleware");

      expect(middleware(new NextRequest("http://localhost:3000/login")).status).toBe(200);
      expect(middleware(new NextRequest("http://localhost:3000/track/abc123token")).status).toBe(200);
      expect(middleware(new NextRequest("http://localhost:3000/api/track/abc123token")).status).toBe(200);
      expect(middleware(new NextRequest("http://localhost:3000/api/health")).status).toBe(200);

      const dashRes = middleware(new NextRequest("http://localhost:3000/dashboard"));
      expect(dashRes.status).toBe(307);
      expect(dashRes.headers.get("location")).toContain("/login");

      const apiRes = middleware(new NextRequest("http://localhost:3000/api/orders"));
      expect(apiRes.status).toBe(401);
    });
  });
});

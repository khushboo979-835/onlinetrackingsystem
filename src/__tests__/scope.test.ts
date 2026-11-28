import { describe, it, expect } from "vitest";
import { ownerScope } from "@/lib/scope";

describe("ownerScope Data Wall Isolation", () => {
  it("should return empty object for admin, granting full access", () => {
    const adminUser = { id: "admin-123", role: "admin", name: "Super Admin" };
    const scope = ownerScope(adminUser);
    expect(scope).toEqual({});
  });

  it("should return ownerId filter for staff, restricting strictly to user id", () => {
    const staffUser = { id: "staff-456", role: "staff", name: "Ramesh Kumar" };
    const scope = ownerScope(staffUser);
    expect(scope).toEqual({ ownerId: "staff-456" });
  });

  it("should treat any non-admin role as staff with ownerId isolation", () => {
    const customUser = { id: "user-789", role: "other", name: "Guest" };
    const scope = ownerScope(customUser);
    expect(scope).toEqual({ ownerId: "user-789" });
  });
});

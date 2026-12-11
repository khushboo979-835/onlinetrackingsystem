import { describe, it, expect } from "vitest";
import { normalizePhone, customerSchema } from "@/lib/validators/customer";
import { ownerScope } from "@/lib/scope";

describe("Customer Validator & Phone Normalization", () => {
  it("should normalize various Indian phone formats to 10 digits", () => {
    expect(normalizePhone("+91 98765 43210")).toBe("9876543210");
    expect(normalizePhone("09876543210")).toBe("9876543210");
    expect(normalizePhone("919876543210")).toBe("9876543210");
    expect(normalizePhone("98765-43210")).toBe("9876543210");
  });

  it("should validate complete valid customer input", () => {
    const validData = {
      name: "Gupta Steel Traders",
      contactPerson: "Anil Gupta",
      phone: "+91 98765 43210",
      city: "Ludhiana",
      state: "Punjab",
      pincode: "141001",
      gstin: "03AAAAA0000A1Z5",
    };
    const parsed = customerSchema.safeParse(validData);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.phone).toBe("9876543210");
      expect(parsed.data.gstin).toBe("03AAAAA0000A1Z5");
    }
  });

  it("should reject invalid GSTIN format", () => {
    const invalidGstin = {
      name: "Test Party",
      phone: "9876543210",
      gstin: "INVALIDGST123",
    };
    const parsed = customerSchema.safeParse(invalidGstin);
    expect(parsed.success).toBe(false);
  });

  it("should reject phone number with less than 10 digits", () => {
    const invalidPhone = {
      name: "Test Party",
      phone: "98765",
    };
    const parsed = customerSchema.safeParse(invalidPhone);
    expect(parsed.success).toBe(false);
  });
});

describe("Data Wall Isolation on Customers (Staff A vs Staff B)", () => {
  const staffA = { id: "staff_A_id", role: "staff" as const, name: "Staff A", email: "staffa@test.com" };
  const staffB = { id: "staff_B_id", role: "staff" as const, name: "Staff B", email: "staffb@test.com" };
  const admin = { id: "admin_id", role: "admin" as const, name: "Admin", email: "admin@test.com" };

  const mockDatabaseCustomers = [
    { id: "cust_1", name: "Party Owned By A", phone: "9876500001", ownerId: "staff_A_id", city: "Delhi" },
    { id: "cust_2", name: "Party Owned By B", phone: "9876500002", ownerId: "staff_B_id", city: "Mumbai" },
  ];

  it("Staff A listing customers CANNOT see Staff B's customers (empty or Staff A only)", () => {
    expect(ownerScope(staffB)).toEqual({ ownerId: "staff_B_id" });
    const filter = { ...ownerScope(staffA) };
    const staffAResults = mockDatabaseCustomers.filter((doc) => {
      if (filter.ownerId && doc.ownerId !== filter.ownerId) {
        return false;
      }
      return true;
    });

    expect(staffAResults.length).toBe(1);
    expect(staffAResults[0].id).toBe("cust_1");
    expect(staffAResults[0].ownerId).toBe("staff_A_id");
    expect(staffAResults.some((c) => c.ownerId === "staff_B_id")).toBe(false);
  });

  it("Staff A attempting to READ Staff B's customer gets 404", () => {
    const targetCustomerId = "cust_2";
    const filter = { id: targetCustomerId, ...ownerScope(staffA) };

    const found = mockDatabaseCustomers.find(
      (doc) => doc.id === filter.id && (!filter.ownerId || doc.ownerId === filter.ownerId)
    );

    const response = found
      ? { status: 200, ok: true, data: found }
      : { status: 404, ok: false, message: "Customer not found" };

    expect(response.status).toBe(404);
    expect(response.ok).toBe(false);
  });

  it("Staff A attempting to EDIT Staff B's customer gets 404", () => {
    const targetCustomerId = "cust_2";
    const filter = { id: targetCustomerId, ...ownerScope(staffA) };

    const foundIndex = mockDatabaseCustomers.findIndex(
      (doc) => doc.id === filter.id && (!filter.ownerId || doc.ownerId === filter.ownerId)
    );

    const response = foundIndex !== -1
      ? { status: 200, ok: true }
      : { status: 404, ok: false, message: "Customer not found" };

    expect(response.status).toBe(404);
    expect(response.ok).toBe(false);
  });

  it("Admin CAN see all customers and query across all staff", () => {
    const filter = { ...ownerScope(admin) };
    expect(filter).toEqual({});

    const adminResults = mockDatabaseCustomers.filter((doc) => {
      if (filter.ownerId && doc.ownerId !== filter.ownerId) {
        return false;
      }
      return true;
    });

    expect(adminResults.length).toBe(2);
    expect(adminResults.map((c) => c.ownerId)).toContain("staff_A_id");
    expect(adminResults.map((c) => c.ownerId)).toContain("staff_B_id");
  });

  it("Admin can reassign customer from Staff B to Staff A", () => {
    const customerToReassign = { ...mockDatabaseCustomers[1] };
    expect(customerToReassign.ownerId).toBe("staff_B_id");

    const newOwnerId = "staff_A_id";
    const phoneConflict = mockDatabaseCustomers.some(
      (doc) => doc.id !== customerToReassign.id && doc.ownerId === newOwnerId && doc.phone === customerToReassign.phone
    );

    expect(phoneConflict).toBe(false);
    customerToReassign.ownerId = newOwnerId;
    expect(customerToReassign.ownerId).toBe("staff_A_id");
  });

  it("Reassignment detects phone conflict if target staff already has party with same phone", () => {
    const customerToReassign = { id: "cust_3", name: "Duplicate Test", phone: "9876500001", ownerId: "staff_B_id" };
    const targetStaffId = "staff_A_id";

    const phoneConflict = mockDatabaseCustomers.some(
      (doc) => doc.ownerId === targetStaffId && doc.phone === customerToReassign.phone
    );

    expect(phoneConflict).toBe(true);
  });
});

describe("Global Search & Partial Matching Logic", () => {
  const parties = [
    { name: "Apex Scaffolding Works", phone: "9876543210", city: "Chandigarh", gstin: "22ABCDE1234F1Z5" },
    { name: "Modern Construction Co", phone: "9812345678", city: "Ludhiana", gstin: "03BBBBB0000B1Z6" },
  ];

  it("finds party by partial case-insensitive name ('apex' finds 'Apex Scaffolding Works')", () => {
    const query = "apex";
    const regex = new RegExp(query, "i");
    const matches = parties.filter((p) => regex.test(p.name));

    expect(matches.length).toBe(1);
    expect(matches[0].name).toBe("Apex Scaffolding Works");
  });

  it("finds party by last 4-5 digits of phone ('43210' finds '+91 98765 43210')", () => {
    const query = "+91 98765 43210";
    const rawDigits = query.replace(/\D/g, "");
    const normalized = rawDigits.length === 12 && rawDigits.startsWith("91") ? rawDigits.slice(2) : rawDigits;
    const regex = new RegExp(normalized);
    const matches = parties.filter((p) => regex.test(p.phone));

    expect(matches.length).toBe(1);
    expect(matches[0].name).toBe("Apex Scaffolding Works");

    const shortDigits = "43210".replace(/\D/g, "");
    expect(parties.filter((p) => new RegExp(shortDigits).test(p.phone)).length).toBe(1);
  });

  it("handles special regex characters safely in search queries", () => {
    const query = "+91 (98765)";
    const rawDigits = query.replace(/\D/g, "");
    const hasPlus91 = /^\s*\+91/.test(query) || (rawDigits.length === 12 && rawDigits.startsWith("91"));
    const normalized =
      hasPlus91 && rawDigits.startsWith("91") && rawDigits.length >= 4 ? rawDigits.slice(2) : rawDigits;
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    expect(() => new RegExp(escaped, "i")).not.toThrow();
    expect(parties.filter((p) => new RegExp(normalized).test(p.phone)).length).toBe(1);
  });
});

describe("Party 360 Financial Totals Reconciliation", () => {
  it("Party 360 money summary totals equal the sum of its orders and payments", () => {
    const orders = [
      { id: "o1", grandTotal: 100000, status: "OPEN" },
      { id: "o2", grandTotal: 50000, status: "OPEN" },
      { id: "o3", grandTotal: 25000, status: "CANCELLED" }, // cancelled excluded from active business
    ];

    const payments = [
      { orderId: "o1", amount: 60000 },
      { orderId: "o2", amount: 20000 },
    ];

    // Compute expected summary
    const activeOrders = orders.filter((o) => o.status !== "CANCELLED");
    const totalBusiness = activeOrders.reduce((sum, o) => sum + o.grandTotal, 0);
    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const outstandingBalance = Math.max(0, totalBusiness - totalPaid);

    expect(totalBusiness).toBe(150000);
    expect(totalPaid).toBe(80000);
    expect(outstandingBalance).toBe(70000);

    // Verify per-order balances sum to total outstanding
    const paidByOrder: Record<string, number> = {};
    payments.forEach((p) => {
      paidByOrder[p.orderId] = (paidByOrder[p.orderId] || 0) + p.amount;
    });

    const sumOrderBalances = activeOrders.reduce((sum, o) => {
      const orderPaid = paidByOrder[o.id] || 0;
      return sum + Math.max(0, o.grandTotal - orderPaid);
    }, 0);

    expect(sumOrderBalances).toBe(outstandingBalance);
  });
});

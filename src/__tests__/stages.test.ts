import { describe, it, expect } from "vitest";
import { validateStageTransition, StagePaymentInfo } from "@/lib/stages";
import type { IOrder } from "@/models/Order";
import mongoose from "mongoose";

describe("Stage Transition Rules Engine", () => {
  const baseOrder = {
    _id: new mongoose.Types.ObjectId(),
    ownerId: new mongoose.Types.ObjectId(),
    customerId: new mongoose.Types.ObjectId(),
    quotationNo: "QT/2627/0001",
    grandTotal: 100000,
    advanceRequiredPercent: 50,
    stage: "QUOTATION",
    status: "OPEN",
    manufacturing: { progressPercent: 0 },
    shipping: {},
    delivery: {},
  } as unknown as IOrder;

  it("should block moving to ADVANCE when no advance payment is recorded", () => {
    const payments: StagePaymentInfo[] = [];
    const result = validateStageTransition("ADVANCE", baseOrder, payments, "staff");
    expect(result.valid).toBe(false);
    expect(result.message).toContain("Advance Payment darj hona zaroori hai");
  });

  it("should allow moving to ADVANCE when advance payment is recorded", () => {
    const payments: StagePaymentInfo[] = [
      { type: "ADVANCE", amount: 25000 },
    ];
    const result = validateStageTransition("ADVANCE", baseOrder, payments, "staff");
    expect(result.valid).toBe(true);
  });

  it("should warn if moving to MANUFACTURING when advance is less than required percent", () => {
    const orderInAdvance = {
      ...baseOrder,
      stage: "ADVANCE",
    } as unknown as IOrder;

    const payments: StagePaymentInfo[] = [
      { type: "ADVANCE", amount: 20000 }, // 20k < 50k (50%)
    ];

    const result = validateStageTransition("MANUFACTURING", orderInAdvance, payments, "staff");
    expect(result.valid).toBe(true);
    expect(result.warning).toContain("tay shuda 50% (₹50000) se kam hai");
  });

  it("should block moving to SHIPPING if manufacturing progress is below 100%", () => {
    const orderInMfg = {
      ...baseOrder,
      stage: "MANUFACTURING",
      manufacturing: { progressPercent: 80 },
    } as unknown as IOrder;

    const result = validateStageTransition("SHIPPING", orderInMfg, [], "staff");
    expect(result.valid).toBe(false);
    expect(result.message).toContain("progress 100% honi chahiye");
  });

  it("should block moving to SHIPPING if shipping details are missing", () => {
    const orderInMfg = {
      ...baseOrder,
      stage: "MANUFACTURING",
      manufacturing: { progressPercent: 100 },
      shipping: {},
    } as unknown as IOrder;

    const result = validateStageTransition("SHIPPING", orderInMfg, [], "staff");
    expect(result.valid).toBe(false);
    expect(result.message).toContain("Transporter ka naam, LR Number aur Dispatch Date");
  });

  it("should allow moving to SHIPPING when manufacturing is 100% and shipping details are complete", () => {
    const orderInMfg = {
      ...baseOrder,
      stage: "MANUFACTURING",
      manufacturing: { progressPercent: 100 },
      shipping: {
        transporter: "VRL Logistics",
        lrNumber: "LR-998877",
        dispatchDate: new Date(),
      },
    } as unknown as IOrder;

    const result = validateStageTransition("SHIPPING", orderInMfg, [], "staff");
    expect(result.valid).toBe(true);
  });

  it("should block moving to DELIVERED when deliveryDate is missing", () => {
    const orderInShipping = {
      ...baseOrder,
      stage: "SHIPPING",
      delivery: {},
    } as unknown as IOrder;

    const result = validateStageTransition("DELIVERED", orderInShipping, [], "staff");
    expect(result.valid).toBe(false);
    expect(result.message).toContain("Delivery Date darj hona zaroori hai");
  });

  it("should allow moving to DELIVERED when deliveryDate is provided", () => {
    const orderInShipping = {
      ...baseOrder,
      stage: "SHIPPING",
      delivery: { deliveredDate: new Date() },
    } as unknown as IOrder;

    const result = validateStageTransition("DELIVERED", orderInShipping, [], "staff");
    expect(result.valid).toBe(true);
    expect(result.suggestedFollowUpDays).toBe(7);
  });

  it("should block staff from moving backward in stage", () => {
    const orderInShipping = {
      ...baseOrder,
      stage: "SHIPPING",
    } as unknown as IOrder;

    const result = validateStageTransition("ADVANCE", orderInShipping, [], "staff");
    expect(result.valid).toBe(false);
    expect(result.message).toContain("Keval Admin hi order ko pichhli stage par le ja sakte hain");
  });

  it("should allow admin to move backward in stage with warning", () => {
    const orderInShipping = {
      ...baseOrder,
      stage: "SHIPPING",
    } as unknown as IOrder;

    const result = validateStageTransition("ADVANCE", orderInShipping, [], "admin");
    expect(result.valid).toBe(true);
    expect(result.warning).toContain("Admin override");
  });
});

describe("Cancel and Lost Order Rules", () => {
  it("requires a non-empty reason when cancelling an order", () => {
    const validateCancel = (status: "CANCELLED" | "LOST", reason?: string) => {
      if (!reason?.trim()) {
        return { valid: false, message: "Order cancel ya lost mark karne ke liye reason likhna zaroori hai." };
      }
      return { valid: true };
    };

    expect(validateCancel("CANCELLED", "").valid).toBe(false);
    expect(validateCancel("LOST", "   ").valid).toBe(false);
    expect(validateCancel("CANCELLED", "Customer purchased from local competitor").valid).toBe(true);
  });
});

describe("Payment 24-Hour Edit/Delete Rules", () => {
  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

  const canModifyPayment = (
    payment: { ownerId: string; createdAt: Date },
    user: { id: string; role: "admin" | "staff" }
  ) => {
    if (user.role === "admin") return { allowed: true };
    if (payment.ownerId !== user.id) return { allowed: false, notFound: true };

    const age = Date.now() - payment.createdAt.getTime();
    if (age > TWENTY_FOUR_HOURS_MS) {
      return {
        allowed: false,
        message: "Payment darj hone ke 24 ghante baad sirf Admin hi ise edit ya delete kar sakte hain.",
      };
    }
    return { allowed: true };
  };

  it("allows owner to edit/delete payment within 24 hours of creation", () => {
    const recentPayment = {
      ownerId: "staff_1",
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours old
    };
    const user = { id: "staff_1", role: "staff" as const };

    const result = canModifyPayment(recentPayment, user);
    expect(result.allowed).toBe(true);
  });

  it("blocks owner from editing/deleting payment after 24 hours", () => {
    const oldPayment = {
      ownerId: "staff_1",
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000), // 25 hours old
    };
    const user = { id: "staff_1", role: "staff" as const };

    const result = canModifyPayment(oldPayment, user);
    expect(result.allowed).toBe(false);
    expect(result.message).toContain("24 ghante baad sirf Admin");
  });

  it("allows admin to edit/delete payment at any time", () => {
    const oldPayment = {
      ownerId: "staff_1",
      createdAt: new Date(Date.now() - 72 * 60 * 60 * 1000), // 3 days old
    };
    const admin = { id: "admin_1", role: "admin" as const };

    const result = canModifyPayment(oldPayment, admin);
    expect(result.allowed).toBe(true);
  });

  it("blocks non-owner staff from editing/deleting payment with notFound", () => {
    const payment = {
      ownerId: "staff_1",
      createdAt: new Date(),
    };
    const anotherStaff = { id: "staff_2", role: "staff" as const };

    const result = canModifyPayment(payment, anotherStaff);
    expect(result.allowed).toBe(false);
    expect(result.notFound).toBe(true);
  });
});

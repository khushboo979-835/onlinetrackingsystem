import { OrderStage, IOrder } from "@/models/Order";

export interface StagePaymentInfo {
  type: string;
  amount: number;
}

export const STAGE_ORDER: OrderStage[] = [
  "QUOTATION",
  "ADVANCE",
  "MANUFACTURING",
  "SHIPPING",
  "DELIVERED",
];

export interface StageValidationResult {
  valid: boolean;
  message?: string;
  warning?: string;
  suggestedFollowUpDays?: number;
}

/**
 * Server-side stage rule engine.
 * Forward-only for staff. Admin can move backward.
 */
export function validateStageTransition(
  targetStage: OrderStage,
  order: IOrder,
  payments: StagePaymentInfo[] = [],
  userRole: "admin" | "staff" = "staff"
): StageValidationResult {
  const currentStage = order.stage;
  const currentIndex = STAGE_ORDER.indexOf(currentStage);
  const targetIndex = STAGE_ORDER.indexOf(targetStage);

  if (targetIndex === -1) {
    return { valid: false, message: "Invalid target stage" };
  }

  if (currentIndex === targetIndex) {
    return { valid: false, message: `Order is already in the ${currentStage} stage.` };
  }

  // Backward movement check
  if (targetIndex < currentIndex) {
    if (userRole !== "admin") {
      return {
        valid: false,
        message: "Only Admin can move an order back to a previous stage.",
      };
    }
    return {
      valid: true,
      warning: `Admin override: Moving order back from ${currentStage} to ${targetStage}.`,
      suggestedFollowUpDays: 1,
    };
  }

  // Forward movement checks
  switch (targetStage) {
    case "ADVANCE": {
      // Must have at least one payment of type ADVANCE
      const hasAdvancePayment = payments.some(
        (p) => p.type === "ADVANCE" && p.amount > 0
      );
      if (!hasAdvancePayment) {
        return {
          valid: false,
          message: "At least one Advance Payment must be recorded before moving to ADVANCE stage.",
        };
      }
      return { valid: true, suggestedFollowUpDays: 2 };
    }

    case "MANUFACTURING": {
      // Advance recorded. Check if advance meets required percent
      const totalAdvance = payments
        .filter((p) => p.type === "ADVANCE")
        .reduce((sum, p) => sum + p.amount, 0);

      const requiredPercent = order.advanceRequiredPercent || 50;
      const requiredAmount = (order.grandTotal * requiredPercent) / 100;

      let warning: string | undefined;
      if (totalAdvance < requiredAmount) {
        warning = `Advance payment (₹${totalAdvance}) is less than the required ${requiredPercent}% (₹${Math.round(
          requiredAmount
        )}).`;
      }

      return { valid: true, warning, suggestedFollowUpDays: 3 };
    }

    case "SHIPPING": {
      // Manufacturing progress must be 100%
      if ((order.manufacturing?.progressPercent || 0) < 100) {
        return {
          valid: false,
          message: "Manufacturing progress must be 100% before moving to SHIPPING stage.",
        };
      }

      // Transporter, LR number, and dispatch date must be filled
      const shipping = order.shipping;
      if (!shipping?.transporter?.trim() || !shipping?.lrNumber?.trim() || !shipping?.dispatchDate) {
        return {
          valid: false,
          message: "Transporter Name, LR Number, and Dispatch Date are required for SHIPPING.",
        };
      }

      return { valid: true, suggestedFollowUpDays: 2 };
    }

    case "DELIVERED": {
      // Delivery date required
      if (!order.delivery?.deliveredDate) {
        return {
          valid: false,
          message: "Delivery Date is required to mark the order as DELIVERED.",
        };
      }
      return { valid: true, suggestedFollowUpDays: 7 }; // Follow-up for balance/feedback
    }

    default:
      return { valid: true };
  }
}

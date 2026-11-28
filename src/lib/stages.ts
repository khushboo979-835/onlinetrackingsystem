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
    return { valid: false, message: `Order pehle se hi ${currentStage} stage par hai.` };
  }

  // Backward movement check
  if (targetIndex < currentIndex) {
    if (userRole !== "admin") {
      return {
        valid: false,
        message: "Keval Admin hi order ko pichhli stage par le ja sakte hain.",
      };
    }
    return {
      valid: true,
      warning: `Admin override: Order ko ${currentStage} se peechhe ${targetStage} par bheja ja raha hai.`,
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
          message: "ADVANCE stage par jaane ke liye kam se kam ek Advance Payment darj hona zaroori hai.",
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
        warning = `Advance payment (₹${totalAdvance}) tay shuda ${requiredPercent}% (₹${Math.round(
          requiredAmount
        )}) se kam hai.`;
      }

      return { valid: true, warning, suggestedFollowUpDays: 3 };
    }

    case "SHIPPING": {
      // Manufacturing progress must be 100%
      if ((order.manufacturing?.progressPercent || 0) < 100) {
        return {
          valid: false,
          message: "SHIPPING stage par jaane ke liye Manufacturing progress 100% honi chahiye.",
        };
      }

      // Transporter, LR number, and dispatch date must be filled
      const shipping = order.shipping;
      if (!shipping?.transporter?.trim() || !shipping?.lrNumber?.trim() || !shipping?.dispatchDate) {
        return {
          valid: false,
          message: "SHIPPING ke liye Transporter ka naam, LR Number aur Dispatch Date bharna zaroori hai.",
        };
      }

      return { valid: true, suggestedFollowUpDays: 2 };
    }

    case "DELIVERED": {
      // Delivery date required
      if (!order.delivery?.deliveredDate) {
        return {
          valid: false,
          message: "DELIVERED mark karne ke liye Delivery Date darj hona zaroori hai.",
        };
      }
      return { valid: true, suggestedFollowUpDays: 7 }; // Follow-up for balance/feedback
    }

    default:
      return { valid: true };
  }
}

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

export type DerivedItemStatus =
  | "NOT_STARTED"
  | "IN_PRODUCTION"
  | "READY"
  | "PARTLY_DISPATCHED"
  | "DISPATCHED";

/**
 * Derives item status strictly from ordered, produced, and dispatched quantities.
 */
export function deriveItemStatus(
  qty: number,
  producedQty: number = 0,
  dispatchedQty: number = 0
): DerivedItemStatus {
  const ordered = Math.max(0, qty);
  const produced = Math.max(0, producedQty);
  const dispatched = Math.max(0, dispatchedQty);

  if (ordered > 0 && dispatched >= ordered - 0.001) {
    return "DISPATCHED";
  }
  if (dispatched > 0) {
    return "PARTLY_DISPATCHED";
  }
  if (ordered > 0 && produced >= ordered - 0.001) {
    return "READY";
  }
  if (produced > 0) {
    return "IN_PRODUCTION";
  }
  return "NOT_STARTED";
}

export interface ShipmentStageCheck {
  status: "DISPATCHED" | "IN_TRANSIT" | "DELIVERED";
}

/**
 * Derives order stage from item dispatch progress and shipment statuses:
 * - DELIVERED only when ALL items are fully dispatched AND all shipments (at least 1) are DELIVERED.
 * - SHIPPING whenever at least one shipment exists.
 */
export function recomputeOrderStageFromDelivery(
  items: Array<{ qty: number; dispatchedQty?: number }>,
  shipments: ShipmentStageCheck[],
  currentStage: OrderStage
): OrderStage {
  if (!shipments || shipments.length === 0) {
    return currentStage;
  }

  const allItemsDispatched =
    items.length > 0 &&
    items.every((it) => (it.dispatchedQty || 0) >= (it.qty || 0) - 0.001);
  const allShipmentsDelivered = shipments.every((s) => s.status === "DELIVERED");

  if (allItemsDispatched && allShipmentsDelivered) {
    return "DELIVERED";
  }

  if (
    currentStage === "QUOTATION" ||
    currentStage === "ADVANCE" ||
    currentStage === "MANUFACTURING" ||
    currentStage === "SHIPPING"
  ) {
    return "SHIPPING";
  }

  return currentStage;
}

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
  userRole: "admin" | "staff" = "staff",
  overrideReason?: string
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
      // Block Manufacturing without any advance payment unless admin overrides with a reason
      const totalAdvance = payments
        .filter((p) => p.type === "ADVANCE")
        .reduce((sum, p) => sum + p.amount, 0);

      if (totalAdvance <= 0) {
        if (userRole === "admin" && overrideReason?.trim()) {
          return {
            valid: true,
            warning: `Admin override without advance payment: ${overrideReason.trim()}`,
            suggestedFollowUpDays: 2,
          };
        }
        return {
          valid: false,
          message:
            "At least one Advance Payment is required before starting MANUFACTURING (or Admin override with reason).",
        };
      }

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

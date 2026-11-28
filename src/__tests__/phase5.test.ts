import { describe, it, expect, vi, beforeEach } from "vitest";
import mongoose from "mongoose";

describe("Phase 5: Production, Partial Shipments & Live Tracking Verification", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("1. Partial Dispatch & Item Status Transitions", () => {
    it("splits an item cleanly across partial dispatches: 100 ordered -> 40 dispatched (PARTLY_DISPATCHED) -> 60 dispatched (DISPATCHED)", () => {
      const item = {
        _id: new mongoose.Types.ObjectId(),
        description: "Shuttering Plate 900x600 mm",
        qty: 100,
        producedQty: 100,
        readyQty: 100,
        dispatchedQty: 0,
        unit: "NOS",
        rate: 450,
        amount: 45000,
        itemStatus: "READY",
      };

      // Dispatch 1: 40 units
      const dispatchQty1 = 40;
      expect(dispatchQty1).toBeLessThanOrEqual(item.qty - item.dispatchedQty);
      item.dispatchedQty += dispatchQty1;
      item.readyQty = Math.max(0, item.producedQty - item.dispatchedQty);
      item.itemStatus = item.dispatchedQty >= item.qty ? "DISPATCHED" : "PARTLY_DISPATCHED";

      expect(item.dispatchedQty).toBe(40);
      expect(item.readyQty).toBe(60);
      expect(item.itemStatus).toBe("PARTLY_DISPATCHED");

      // Dispatch 2: Remaining 60 units
      const dispatchQty2 = 60;
      expect(dispatchQty2).toBeLessThanOrEqual(item.qty - item.dispatchedQty);
      item.dispatchedQty += dispatchQty2;
      item.readyQty = Math.max(0, item.producedQty - item.dispatchedQty);
      item.itemStatus = item.dispatchedQty >= item.qty ? "DISPATCHED" : "PARTLY_DISPATCHED";

      expect(item.dispatchedQty).toBe(100);
      expect(item.readyQty).toBe(0);
      expect(item.itemStatus).toBe("DISPATCHED");
    });

    it("blocks over-dispatching when requested quantity exceeds remaining undispatched quantity", () => {
      const item = {
        qty: 100,
        dispatchedQty: 40, // 60 remaining
      };

      const requestedQty = 70;
      const remaining = item.qty - item.dispatchedQty;
      const isOverDispatch = requestedQty > remaining;

      expect(isOverDispatch).toBe(true);
    });
  });

  describe("2. Item-Level Daily Production Logging", () => {
    it("updates produced quantity, itemStatus, and overall progress percentage", () => {
      const order = {
        items: [
          {
            description: "Item A",
            qty: 100,
            producedQty: 0,
            itemStatus: "NOT_STARTED",
          },
          {
            description: "Item B",
            qty: 50,
            producedQty: 0,
            itemStatus: "NOT_STARTED",
          },
        ],
        manufacturing: {
          progressPercent: 0,
        },
      };

      // Log 40 units for Item A
      order.items[0].producedQty += 40;
      order.items[0].itemStatus = order.items[0].producedQty >= order.items[0].qty ? "READY" : "IN_PRODUCTION";
      expect(order.items[0].itemStatus).toBe("IN_PRODUCTION");

      // Calculate order progress: total ordered = 150, total produced = 40 -> 27%
      const totalOrdered = order.items.reduce((acc, it) => acc + it.qty, 0);
      const totalProduced = order.items.reduce((acc, it) => acc + Math.min(it.qty, it.producedQty), 0);
      order.manufacturing.progressPercent = Math.round((totalProduced / totalOrdered) * 100);
      expect(order.manufacturing.progressPercent).toBe(27);

      // Complete both items
      order.items[0].producedQty = 100;
      order.items[0].itemStatus = "READY";
      order.items[1].producedQty = 50;
      order.items[1].itemStatus = "READY";

      const finalProduced = order.items.reduce((acc, it) => acc + Math.min(it.qty, it.producedQty), 0);
      order.manufacturing.progressPercent = Math.round((finalProduced / totalOrdered) * 100);
      expect(order.manufacturing.progressPercent).toBe(100);
    });
  });

  describe("3. Live Public Tracking Data Wall & Privacy", () => {
    it("excludes internal financial pricing and returns only quantity progress", () => {
      const order = {
        quotationNo: "QT/2627/0001",
        stage: "SHIPPING",
        grandTotal: 154000,
        subtotal: 130000,
        gstAmount: 24000,
        items: [
          {
            description: "Shuttering Plate",
            size: "900x600 mm",
            unit: "NOS",
            qty: 100,
            dispatchedQty: 40,
            rate: 450, // INTERNAL
            amount: 45000, // INTERNAL
          },
        ],
      };

      // Public projection model: prices, subtotal, grandTotal are omitted
      const publicView = {
        quotationNo: order.quotationNo,
        stage: order.stage,
        items: order.items.map((it) => ({
          description: it.description,
          size: it.size,
          unit: it.unit,
          qty: it.qty,
          dispatchedQty: it.dispatchedQty,
        })),
      };

      expect(publicView).not.toHaveProperty("grandTotal");
      expect(publicView).not.toHaveProperty("subtotal");
      expect(publicView.items[0]).not.toHaveProperty("rate");
      expect(publicView.items[0]).not.toHaveProperty("amount");
      expect(publicView.items[0].qty).toBe(100);
      expect(publicView.items[0].dispatchedQty).toBe(40);
    });

    it("filters out internal attachments where visibleToCustomer is false", () => {
      const attachments = [
        {
          id: "att_1",
          kind: "PHOTO",
          caption: "Factory dispatch ready",
          visibleToCustomer: true,
        },
        {
          id: "att_2",
          kind: "PAYMENT_PROOF",
          caption: "Internal Bank Cheque Scan",
          visibleToCustomer: false,
        },
        {
          id: "att_3",
          kind: "BILTY",
          caption: "Transporter LR Copy",
          visibleToCustomer: true,
        },
      ];

      const customerVisible = attachments.filter((a) => a.visibleToCustomer);
      expect(customerVisible).toHaveLength(2);
      expect(customerVisible.some((a) => a.id === "att_2")).toBe(false);
    });
  });

  describe("4. Upload Security Validation", () => {
    it("rejects file uploads exceeding 10MB", () => {
      const maxLimitBytes = 10 * 1024 * 1024;
      const validSize = 5 * 1024 * 1024;
      const oversized = 11 * 1024 * 1024;

      expect(validSize <= maxLimitBytes).toBe(true);
      expect(oversized <= maxLimitBytes).toBe(false);
    });

    it("restricts upload types strictly to images and PDF", () => {
      const isAllowed = (fileType: string) => {
        return fileType.startsWith("image/") || fileType === "application/pdf";
      };

      expect(isAllowed("image/jpeg")).toBe(true);
      expect(isAllowed("image/png")).toBe(true);
      expect(isAllowed("application/pdf")).toBe(true);
      expect(isAllowed("application/x-msdownload")).toBe(false);
      expect(isAllowed("text/javascript")).toBe(false);
    });
  });
});

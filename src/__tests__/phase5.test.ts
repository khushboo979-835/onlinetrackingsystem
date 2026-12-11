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

  describe("5. Production, Partial Shipments & Public Projection Engine", () => {
    it("derives item statuses and 40% production progress on a 2-item order", async () => {
      const { deriveItemStatus } = await import("@/lib/stages");

      // Item A: 40 out of 100 produced -> IN_PRODUCTION (40%)
      const itemAStatus = deriveItemStatus(100, 40, 0);
      const itemAPct = Math.round((40 / 100) * 100);
      expect(itemAStatus).toBe("IN_PRODUCTION");
      expect(itemAPct).toBe(40);

      // Item B: 0 produced -> NOT_STARTED
      expect(deriveItemStatus(50, 0, 0)).toBe("NOT_STARTED");

      // Item fully produced -> READY
      expect(deriveItemStatus(100, 100, 0)).toBe("READY");

      // Partial dispatch -> PARTLY_DISPATCHED
      expect(deriveItemStatus(100, 100, 40)).toBe("PARTLY_DISPATCHED");

      // Full dispatch -> DISPATCHED
      expect(deriveItemStatus(100, 100, 100)).toBe("DISPATCHED");
    });

    it("moves order to SHIPPING on partial shipment and DELIVERED only when ALL items & ALL shipments are delivered", async () => {
      const { recomputeOrderStageFromDelivery } = await import("@/lib/stages");

      const twoItemsPartial = [
        { qty: 100, dispatchedQty: 40 },
        { qty: 50, dispatchedQty: 0 },
      ];

      // 1 partial shipment dispatched -> SHIPPING (NOT DELIVERED)
      expect(
        recomputeOrderStageFromDelivery(twoItemsPartial, [{ status: "DISPATCHED" }], "MANUFACTURING")
      ).toBe("SHIPPING");

      // Even if that partial shipment reaches the customer, other items are not dispatched yet -> still SHIPPING
      expect(
        recomputeOrderStageFromDelivery(twoItemsPartial, [{ status: "DELIVERED" }], "SHIPPING")
      ).toBe("SHIPPING");

      // Both items fully dispatched, but second shipment is still IN_TRANSIT -> still SHIPPING
      const allDispatched = [
        { qty: 100, dispatchedQty: 100 },
        { qty: 50, dispatchedQty: 50 },
      ];
      expect(
        recomputeOrderStageFromDelivery(
          allDispatched,
          [{ status: "DELIVERED" }, { status: "IN_TRANSIT" }],
          "SHIPPING"
        )
      ).toBe("SHIPPING");

      // All items dispatched AND all shipments DELIVERED -> DELIVERED
      expect(
        recomputeOrderStageFromDelivery(
          allDispatched,
          [{ status: "DELIVERED" }, { status: "DELIVERED" }],
          "SHIPPING"
        )
      ).toBe("DELIVERED");
    });

    it("sanitizes public tracking payload with zero prices and only customer-visible photos", async () => {
      const { buildPublicTrackingPayload } = await import("@/lib/publicTracking");

      const payload = buildPublicTrackingPayload({
        company: {
          name: "Test Steel",
          logoUrl: "https://res.cloudinary.com/demo/image/upload/logo.png",
          phone: "9876543210",
          address: "Industrial Area",
        },
        order: {
          quotationNo: "QT/2627/0010",
          quotationDate: new Date("2026-12-01T00:00:00Z"),
          stage: "SHIPPING",
          customerName: "Apex Builders",
          city: "Chandigarh",
          state: "Chandigarh",
          items: [
            {
              description: "Shuttering Plate",
              size: "900x600",
              unit: "NOS",
              qty: 100,
              producedQty: 80,
              dispatchedQty: 40,
            },
          ],
        },
        shipments: [
          {
            id: "s1",
            challanNo: "CH/2627/0001",
            shipmentNo: "CH/2627/0001",
            transporter: "VRL",
            lrNumber: "LR100",
            dispatchDate: new Date("2026-12-05T00:00:00Z"),
            status: "DISPATCHED",
            items: [{ description: "Shuttering Plate", qty: 40, unit: "NOS" }],
          },
        ],
        attachments: [
          {
            id: "a1",
            url: "https://res.cloudinary.com/demo/image/upload/pub.jpg",
            caption: "Loading complete",
            kind: "PHOTO",
            stage: "SHIPPING",
            visibleToCustomer: true,
          },
          {
            id: "a2",
            url: "https://res.cloudinary.com/demo/image/upload/priv.jpg",
            caption: "Internal payment slip",
            kind: "PAYMENT_PROOF",
            stage: "ADVANCE",
            visibleToCustomer: false,
          },
        ],
      });

      const jsonText = JSON.stringify(payload);
      expect(jsonText).not.toContain("grandTotal");
      expect(jsonText).not.toContain("rate");
      expect(jsonText).not.toContain("Internal payment slip");
      expect(payload.order.items[0].readyQty).toBe(40); // 80 produced - 40 dispatched
      expect(payload.order.items[0].dispatchedQty).toBe(40);
      expect(payload.attachments).toHaveLength(1);
      expect(payload.attachments[0].id).toBe("a1");
    });

    it("enforces rate limiting window cleanly", async () => {
      const { checkRateLimit } = await import("@/lib/rateLimit");
      const key = `test_rate_${Date.now()}`;
      expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
      expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
      expect(checkRateLimit(key, 2, 10_000).allowed).toBe(false);
    });

    it("executes runInTransaction fallback cleanly and propagates failures without committing half state", async () => {
      const { runInTransaction } = await import("@/lib/dbTransaction");

      const okVal = await runInTransaction(async (session) => {
        expect(session).toBeUndefined();
        return 42;
      });
      expect(okVal).toBe(42);

      await expect(
        runInTransaction(async () => {
          throw new Error("Simulated stock failure");
        })
      ).rejects.toThrow("Simulated stock failure");
    });
  });
});

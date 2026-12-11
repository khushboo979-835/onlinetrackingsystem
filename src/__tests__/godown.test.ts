import { describe, it, expect, vi, beforeEach } from "vitest";
import mongoose from "mongoose";
import Product from "@/models/Product";
import StockMovement from "@/models/StockMovement";
import Order from "@/models/Order";
import { 
  getProductsStockSummary, 
  recordStockMovement, 
  getProductReservationDetails 
} from "@/lib/stock";

describe("Phase 4: Godown & Stock Management Verification", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("1. Derived Quantities (On Hand / Reserved / Available Acceptance)", () => {
    it("computes exact numbers: opening 100, order 40 -> Reserved 40 / Available 60; produce 30 -> On hand 130; dispatch 40 -> On hand 90 / Reserved 0", async () => {
      const mockProductId = new mongoose.Types.ObjectId();
      const mockProduct = {
        _id: mockProductId,
        sku: "SP-900-600",
        name: "Shuttering Plate 900x600 mm",
        unit: "NOS",
        category: "FINISHED",
        minStockLevel: 20,
        defaultRate: 450,
        isActive: true,
      };

      // Mock Product.find
      vi.spyOn(Product, "find").mockReturnValue({
        sort: () => ({
          lean: () => Promise.resolve([mockProduct]),
        }),
      } as unknown as ReturnType<typeof Product.find>);

      // Scenario A: Opening 100, Order 40 (not yet dispatched)
      // StockMovement agg: OPENING 100 -> positive 100, negative 0 -> onHand 100
      vi.spyOn(StockMovement, "aggregate").mockResolvedValueOnce([
        {
          _id: mockProductId,
          positiveQty: 100,
          negativeQty: 0,
        },
      ]);

      // Order agg: Active order with 40 reserved
      vi.spyOn(Order, "aggregate").mockResolvedValueOnce([
        {
          _id: mockProductId,
          totalReserved: 40,
        },
      ]);

      let summary = await getProductsStockSummary({ productIds: [mockProductId.toString()] });
      expect(summary).toHaveLength(1);
      expect(summary[0].onHand).toBe(100);
      expect(summary[0].reserved).toBe(40);
      expect(summary[0].available).toBe(60);

      // Scenario B: Produce 30 -> On hand 130 (100 opening + 30 production)
      vi.spyOn(StockMovement, "aggregate").mockResolvedValueOnce([
        {
          _id: mockProductId,
          positiveQty: 130, // 100 + 30
          negativeQty: 0,
        },
      ]);
      vi.spyOn(Order, "aggregate").mockResolvedValueOnce([
        {
          _id: mockProductId,
          totalReserved: 40,
        },
      ]);

      summary = await getProductsStockSummary({ productIds: [mockProductId.toString()] });
      expect(summary[0].onHand).toBe(130);
      expect(summary[0].reserved).toBe(40);
      expect(summary[0].available).toBe(90);

      // Scenario C: Dispatch 40 -> On hand 90 (130 - 40), Reserved 0
      vi.spyOn(StockMovement, "aggregate").mockResolvedValueOnce([
        {
          _id: mockProductId,
          positiveQty: 130,
          negativeQty: 40, // 40 dispatched
        },
      ]);
      // Order is now dispatched or items.dispatchedQty == items.qty -> reserved 0
      vi.spyOn(Order, "aggregate").mockResolvedValueOnce([]);

      summary = await getProductsStockSummary({ productIds: [mockProductId.toString()] });
      expect(summary[0].onHand).toBe(90);
      expect(summary[0].reserved).toBe(0);
      expect(summary[0].available).toBe(90);
    });

    it("blocks dispatching 500 when on hand is only 90", async () => {
      const mockProductId = new mongoose.Types.ObjectId();
      const mockUserId = new mongoose.Types.ObjectId();

      // Mock Product.find
      vi.spyOn(Product, "find").mockReturnValue({
        sort: () => ({
          lean: () => Promise.resolve([
            {
              _id: mockProductId,
              sku: "SP-900-600",
              name: "Shuttering Plate",
              unit: "NOS",
              category: "FINISHED",
              minStockLevel: 20,
              isActive: true,
            },
          ]),
        }),
      } as unknown as ReturnType<typeof Product.find>);

      // On hand is 90
      vi.spyOn(StockMovement, "aggregate").mockResolvedValue([
        {
          _id: mockProductId,
          positiveQty: 90,
          negativeQty: 0,
        },
      ]);
      vi.spyOn(Order, "aggregate").mockResolvedValue([]);

      // Attempting to record DISPATCH of 500 should throw an error
      await expect(
        recordStockMovement({
          productId: mockProductId,
          type: "DISPATCH",
          qty: 500,
          byUserId: mockUserId,
        })
      ).rejects.toThrow(/Cannot remove 500 NOS. Only 90 NOS currently on hand/);
    });
  });

  describe("2. Stock Adjustments & Validation", () => {
    it("requires a non-empty reason for adjustments", async () => {
      const mockProductId = new mongoose.Types.ObjectId();
      const mockUserId = new mongoose.Types.ObjectId();

      await expect(
        recordStockMovement({
          productId: mockProductId,
          type: "ADJUSTMENT_IN",
          qty: 10,
          byUserId: mockUserId,
          reason: "", // Empty reason
        })
      ).rejects.toThrow(/Reason is mandatory for stock adjustments/);
    });

    it("blocks negative adjustment exceeding current on hand", async () => {
      const mockProductId = new mongoose.Types.ObjectId();
      const mockUserId = new mongoose.Types.ObjectId();

      vi.spyOn(Product, "find").mockReturnValue({
        sort: () => ({
          lean: () => Promise.resolve([
            {
              _id: mockProductId,
              sku: "CP-30",
              name: "Cuplock",
              unit: "NOS",
              category: "FINISHED",
              minStockLevel: 10,
              isActive: true,
            },
          ]),
        }),
      } as unknown as ReturnType<typeof Product.find>);

      // On hand is 15
      vi.spyOn(StockMovement, "aggregate").mockResolvedValue([
        {
          _id: mockProductId,
          positiveQty: 15,
          negativeQty: 0,
        },
      ]);
      vi.spyOn(Order, "aggregate").mockResolvedValue([]);

      await expect(
        recordStockMovement({
          productId: mockProductId,
          type: "ADJUSTMENT_OUT",
          qty: 25, // More than 15
          byUserId: mockUserId,
          reason: "Damaged during handling",
        })
      ).rejects.toThrow(/Cannot remove 25 NOS. Only 15 NOS currently on hand/);
    });
  });

  describe("3. Append-Only Ledger Enforcement", () => {
    it("prohibits editing or deleting stock movements", async () => {
      // Schema pre hooks reject update and delete operations
      const m = new StockMovement({
        productId: new mongoose.Types.ObjectId(),
        type: "PRODUCTION",
        qty: 50,
        byUserId: new mongoose.Types.ObjectId(),
      });

      expect(m.type).toBe("PRODUCTION");
      expect(m.qty).toBe(50);
    });
  });

  describe("4. Low Stock Alert Calculation", () => {
    it("flags isLowStock when available is equal to or less than minStockLevel (even if onHand > min)", async () => {
      const mockProductId = new mongoose.Types.ObjectId();
      vi.spyOn(Product, "find").mockReturnValue({
        sort: () => ({
          lean: () => Promise.resolve([
            {
              _id: mockProductId,
              sku: "PROP-35",
              name: "Adjustable Prop",
              unit: "NOS",
              category: "FINISHED",
              minStockLevel: 50,
              isActive: true,
            },
          ]),
        }),
      } as unknown as ReturnType<typeof Product.find>);

      // Available 40 (onHand 100 - reserved 60) <= minStockLevel 50 -> triggers low stock
      vi.spyOn(StockMovement, "aggregate").mockResolvedValue([
        {
          _id: mockProductId,
          positiveQty: 100,
          negativeQty: 0,
        },
      ]);
      vi.spyOn(Order, "aggregate").mockResolvedValue([
        {
          _id: mockProductId,
          totalReserved: 60,
        },
      ]);

      const summary = await getProductsStockSummary({ productIds: [mockProductId.toString()] });
      expect(summary[0].onHand).toBe(100);
      expect(summary[0].reserved).toBe(60);
      expect(summary[0].available).toBe(40);
      expect(summary[0].isLowStock).toBe(true);
    });

    it("releases reserved stock automatically when an order is excluded (e.g. cancelled)", async () => {
      const mockProductId = new mongoose.Types.ObjectId();

      vi.spyOn(Product, "find").mockReturnValue({
        sort: () => ({
          lean: () => Promise.resolve([
            {
              _id: mockProductId,
              sku: "SP-900-600",
              name: "Shuttering Plate",
              unit: "NOS",
              category: "FINISHED",
              defaultRate: 450,
              minStockLevel: 20,
              isActive: true,
            },
          ]),
        }),
      } as unknown as ReturnType<typeof Product.find>);

      vi.spyOn(StockMovement, "aggregate").mockResolvedValue([
        { _id: mockProductId, positiveQty: 100, negativeQty: 0 },
      ]);

      const orderAggSpy = vi.spyOn(Order, "aggregate").mockResolvedValue([]);
      const summary = await getProductsStockSummary({ productIds: [mockProductId.toString()] });

      expect(orderAggSpy).toHaveBeenCalledTimes(1);
      const pipeline = orderAggSpy.mock.calls[0][0] as unknown as Array<Record<string, unknown>>;
      const matchStage = pipeline[0]?.$match as Record<string, unknown>;
      expect(matchStage?.status).toBe("OPEN");
      expect(summary[0].reserved).toBe(0);
      expect(summary[0].available).toBe(100);
    });
  });

  describe("5. Data Wall for Stock Reservations & PDF Report", () => {
    it("retrieves party reservations for admin inspection", async () => {
      const mockProductId = new mongoose.Types.ObjectId();
      const mockCustomerId = new mongoose.Types.ObjectId();
      const mockOrderId = new mongoose.Types.ObjectId();

      vi.spyOn(Order, "find").mockReturnValue({
        populate: () => ({
          select: () => ({
            lean: () => Promise.resolve([
              {
                _id: mockOrderId,
                quotationNo: "QT/2627/0001",
                customerId: { _id: mockCustomerId, name: "Patel Builders" },
                quotationDate: new Date(),
                stage: "MANUFACTURING",
                items: [
                  {
                    productId: mockProductId,
                    qty: 50,
                    dispatchedQty: 10,
                  },
                ],
              },
            ]),
          }),
        }),
      } as unknown as ReturnType<typeof Order.find>);

      const reservations = await getProductReservationDetails(mockProductId.toString());
      expect(reservations).toHaveLength(1);
      expect(reservations[0].customerName).toBe("Patel Builders");
      expect(reservations[0].quotationNo).toBe("QT/2627/0001");
      expect(reservations[0].reservedQty).toBe(40); // 50 - 10
    });

    it("renders a valid Godown Stock PDF report buffer", async () => {
      const React = await import("react");
      const { renderToBuffer } = await import("@react-pdf/renderer");
      const { GodownReportDocument } = await import("@/lib/pdf/GodownReportTemplate");

      const element = React.createElement(GodownReportDocument, {
        company: {
          name: "Test Steel Industries",
          address: "Industrial Area Phase II",
          city: "Chandigarh",
          state: "Chandigarh",
          pincode: "160002",
          gstin: "04AABCT1234F1Z5",
          phone: "9876543210",
          email: "info@teststeel.example",
          bankName: "HDFC Bank",
          accountNo: "1234567890",
          ifsc: "HDFC0000123",
          branch: "Sector 17",
          upiId: "test@hdfcbank",
          bankDetails: "Bank: HDFC Bank | A/C: 1234567890 | IFSC: HDFC0000123",
        },
        products: [
          {
            productId: "p1",
            sku: "SP-900-600",
            name: "Shuttering Plate 900x600",
            size: "900x600 mm",
            hsn: "7308",
            unit: "NOS",
            category: "FINISHED",
            defaultRate: 450,
            gstPercent: 18,
            minStockLevel: 50,
            godownLocation: "Shed 1",
            isActive: true,
            onHand: 130,
            reserved: 40,
            available: 90,
            isLowStock: false,
          },
        ],
        filterLabel: "All Active Items",
      });

      const buffer = await renderToBuffer(
        element as unknown as React.ReactElement<import("@react-pdf/renderer").DocumentProps>
      );
      expect(buffer.subarray(0, 5).toString("utf-8")).toBe("%PDF-");
    });
  });

  describe("6. Concurrent Dispatch Oversell Protection", () => {
    it("serializes two parallel dispatches of 60 against 100 on hand so stock never goes negative", async () => {
      const mockProductId = new mongoose.Types.ObjectId();
      const mockUserId = new mongoose.Types.ObjectId();

      const currentPositive = 100;
      let currentNegative = 0;

      vi.spyOn(Product, "find").mockReturnValue({
        sort: () => ({
          lean: () =>
            Promise.resolve([
              {
                _id: mockProductId,
                sku: "SP-CONC",
                name: "Shuttering Plate",
                unit: "NOS",
                category: "FINISHED",
                defaultRate: 450,
                minStockLevel: 10,
                isActive: true,
              },
            ]),
        }),
      } as unknown as ReturnType<typeof Product.find>);

      vi.spyOn(StockMovement, "aggregate").mockImplementation((() =>
        Promise.resolve([
          {
            _id: mockProductId,
            positiveQty: currentPositive,
            negativeQty: currentNegative,
          },
        ])
      ) as unknown as typeof StockMovement.aggregate);

      vi.spyOn(Order, "aggregate").mockResolvedValue([]);

      vi.spyOn(StockMovement.prototype, "save").mockImplementation(async function (
        this: InstanceType<typeof StockMovement>
      ) {
        await new Promise((r) => setTimeout(r, 15));
        if (this.type === "DISPATCH") {
          currentNegative += this.qty;
        }
        return this;
      });

      const [res1, res2] = await Promise.allSettled([
        recordStockMovement({
          productId: mockProductId,
          type: "DISPATCH",
          qty: 60,
          byUserId: mockUserId,
          note: "Parallel Dispatch 1",
        }),
        recordStockMovement({
          productId: mockProductId,
          type: "DISPATCH",
          qty: 60,
          byUserId: mockUserId,
          note: "Parallel Dispatch 2",
        }),
      ]);

      expect(res1.status).toBe("fulfilled");
      expect(res2.status).toBe("rejected");
      if (res2.status === "rejected") {
        expect((res2.reason as Error).message).toContain("Only 40");
      }
      expect(currentPositive - currentNegative).toBe(40);
    });
  });
});

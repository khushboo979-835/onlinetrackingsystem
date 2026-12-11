import mongoose from "mongoose";
import StockMovement, { StockMovementType } from "@/models/StockMovement";
import Order from "@/models/Order";
import Product from "@/models/Product";

export interface ProductStockInfo {
  productId: string;
  sku: string;
  name: string;
  size?: string;
  hsn: string;
  unit: string;
  category: "FINISHED" | "RAW";
  minStockLevel: number;
  godownLocation?: string;
  defaultRate: number;
  gstPercent: number;
  onHand: number;
  reserved: number;
  available: number;
  isLowStock: boolean;
  isActive: boolean;
}

export interface ReservationDetail {
  orderId: string;
  quotationNo: string;
  customerId: string;
  customerName: string;
  reservedQty: number;
  stage: string;
  quotationDate: Date;
}

/**
 * Positive movement types that increase on-hand stock
 */
export const POSITIVE_TYPES: StockMovementType[] = [
  "OPENING",
  "PURCHASE",
  "PRODUCTION",
  "RETURN",
  "ADJUSTMENT_IN",
];

/**
 * Negative movement types that decrease on-hand stock
 */
export const NEGATIVE_TYPES: StockMovementType[] = [
  "DISPATCH",
  "ADJUSTMENT_OUT",
];

/**
 * Computes on-hand, reserved, and available quantities for products.
 * Append-only movements are aggregated to derive On Hand.
 * Active orders (ADVANCE, MANUFACTURING, SHIPPING) reserve stock.
 */
export async function getProductsStockSummary(
  filterOptions?: {
    productIds?: string[];
    category?: string;
    search?: string;
    lowStockOnly?: boolean;
    activeOnly?: boolean;
    session?: mongoose.ClientSession;
  }
): Promise<ProductStockInfo[]> {
  const productQuery: Record<string, unknown> = {};
  if (filterOptions?.activeOnly !== false) {
    productQuery.isActive = true;
  }
  if (filterOptions?.category && filterOptions.category !== "ALL") {
    productQuery.category = filterOptions.category;
  }
  if (filterOptions?.productIds && filterOptions.productIds.length > 0) {
    productQuery._id = {
      $in: filterOptions.productIds.map((id) => new mongoose.Types.ObjectId(id)),
    };
  }
  if (filterOptions?.search?.trim()) {
    const s = filterOptions.search.trim();
    productQuery.$or = [
      { name: { $regex: s, $options: "i" } },
      { sku: { $regex: s, $options: "i" } },
      { size: { $regex: s, $options: "i" } },
      { hsn: { $regex: s, $options: "i" } },
    ];
  }

  const productFindQuery = Product.find(productQuery).sort({ sku: 1 });
  if (filterOptions?.session) {
    productFindQuery.session(filterOptions.session);
  }
  const products = await productFindQuery.lean();
  if (!products.length) return [];

  const matchedProductIds = products.map((p) => p._id);

  // 1. Aggregate Stock Movements for On-Hand stock
  const movementPipeline = StockMovement.aggregate([
    {
      $match: {
        productId: { $in: matchedProductIds },
      },
    },
    {
      $group: {
        _id: "$productId",
        positiveQty: {
          $sum: {
            $cond: [{ $in: ["$type", POSITIVE_TYPES] }, "$qty", 0],
          },
        },
        negativeQty: {
          $sum: {
            $cond: [{ $in: ["$type", NEGATIVE_TYPES] }, "$qty", 0],
          },
        },
      },
    },
  ]);
  if (filterOptions?.session) {
    movementPipeline.session(filterOptions.session);
  }
  const movementAgg = await movementPipeline;

  const onHandMap = new Map<string, number>();
  for (const m of movementAgg) {
    const netOnHand = (m.positiveQty || 0) - (m.negativeQty || 0);
    onHandMap.set(m._id.toString(), Math.round(netOnHand * 100) / 100);
  }

  // 2. Aggregate Reserved Stock from Active Orders
  // Active stages: ADVANCE, MANUFACTURING, SHIPPING
  const reservedAgg = await Order.aggregate([
    {
      $match: {
        stage: { $in: ["ADVANCE", "MANUFACTURING", "SHIPPING"] },
        status: "OPEN",
      },
    },
    { $unwind: "$items" },
    {
      $match: {
        "items.productId": { $in: matchedProductIds },
      },
    },
    {
      $project: {
        productId: "$items.productId",
        reserved: {
          $max: [
            0,
            {
              $subtract: [
                { $ifNull: ["$items.qty", 0] },
                { $ifNull: ["$items.dispatchedQty", 0] },
              ],
            },
          ],
        },
      },
    },
    {
      $group: {
        _id: "$productId",
        totalReserved: { $sum: "$reserved" },
      },
    },
  ]);

  const reservedMap = new Map<string, number>();
  for (const r of reservedAgg) {
    reservedMap.set(r._id.toString(), Math.round((r.totalReserved || 0) * 100) / 100);
  }

  // 3. Assemble complete stock summary
  const summary: ProductStockInfo[] = products.map((p) => {
    const idStr = p._id.toString();
    const onHand = onHandMap.get(idStr) ?? 0;
    const reserved = reservedMap.get(idStr) ?? 0;
    const available = Math.round(Math.max(0, onHand - reserved) * 100) / 100;
    const minStock = p.minStockLevel || 0;
    const isLowStock = available <= minStock;

    return {
      productId: idStr,
      sku: p.sku,
      name: p.name,
      size: p.size,
      hsn: p.hsn || "7308",
      unit: p.unit,
      category: p.category,
      minStockLevel: minStock,
      godownLocation: p.godownLocation,
      defaultRate: p.defaultRate || 0,
      gstPercent: p.gstPercent ?? 18,
      onHand,
      reserved,
      available,
      isLowStock,
      isActive: p.isActive,
    };
  });

  if (filterOptions?.lowStockOnly) {
    return summary.filter((s) => s.isLowStock);
  }

  return summary;
}

/**
 * Calculates stock for a single product
 */
export async function getSingleProductStock(
  productId: string | mongoose.Types.ObjectId,
  session?: mongoose.ClientSession
): Promise<ProductStockInfo | null> {
  const pid = productId.toString();
  const results = await getProductsStockSummary({
    productIds: [pid],
    activeOnly: false,
    session,
  });
  return results[0] || null;
}

/**
 * Reservation breakdown for a product.
 * NOTE: As per Section 3 (Roles & Data Wall), reservation breakdown with party details
 * is STRICTLY ADMIN-ONLY. Staff may only receive total quantities.
 */
export async function getProductReservationDetails(
  productId: string
): Promise<ReservationDetail[]> {
  const pObjectId = new mongoose.Types.ObjectId(productId);

  const orders = await Order.find({
    stage: { $in: ["ADVANCE", "MANUFACTURING", "SHIPPING"] },
    status: "OPEN",
    "items.productId": pObjectId,
  })
    .populate("customerId", "name")
    .select("quotationNo customerId quotationDate stage items")
    .lean();

  const details: ReservationDetail[] = [];

  for (const ord of orders) {
    const custName =
      ord.customerId && typeof ord.customerId === "object" && "name" in ord.customerId
        ? (ord.customerId as { name: string }).name
        : "Unknown Party";

    for (const it of ord.items) {
      if (it.productId && it.productId.toString() === productId) {
        const reservedQty = Math.max(0, (it.qty || 0) - (it.dispatchedQty || 0));
        if (reservedQty > 0) {
          details.push({
            orderId: ord._id.toString(),
            quotationNo: ord.quotationNo,
            customerId:
              ord.customerId && typeof ord.customerId === "object" && "_id" in ord.customerId
                ? (ord.customerId as { _id: mongoose.Types.ObjectId })._id.toString()
                : String(ord.customerId || ""),
            customerName: custName,
            reservedQty: Math.round(reservedQty * 100) / 100,
            stage: ord.stage,
            quotationDate: ord.quotationDate,
          });
        }
      }
    }
  }

  return details;
}

/**
 * Per-product async mutex to serialize concurrent negative stock movements
 * so simultaneous dispatches cannot oversell on-hand inventory.
 */
const productLockQueues = new Map<string, Promise<void>>();

async function withProductLock<T>(productId: string, fn: () => Promise<T>): Promise<T> {
  const previous = productLockQueues.get(productId) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current);
  productLockQueues.set(productId, chained);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (productLockQueues.get(productId) === chained) {
      productLockQueues.delete(productId);
    }
  }
}

/**
 * Helper to record a stock movement with safety validations and concurrency serialization.
 */
export async function recordStockMovement(params: {
  productId: string | mongoose.Types.ObjectId;
  type: StockMovementType;
  qty: number;
  byUserId: string | mongoose.Types.ObjectId;
  orderId?: string | mongoose.Types.ObjectId;
  orderItemId?: string;
  shipmentId?: string | mongoose.Types.ObjectId;
  note?: string;
  reason?: string;
  session?: mongoose.ClientSession;
}): Promise<InstanceType<typeof StockMovement>> {
  if (params.qty <= 0) {
    throw new Error("Quantity must be greater than zero");
  }

  // Adjustments require a reason
  if (
    (params.type === "ADJUSTMENT_IN" || params.type === "ADJUSTMENT_OUT") &&
    (!params.reason || !params.reason.trim())
  ) {
    throw new Error("Reason is mandatory for stock adjustments");
  }

  return withProductLock(params.productId.toString(), async () => {
    // Check on-hand if reducing stock
    if (params.type === "DISPATCH" || params.type === "ADJUSTMENT_OUT") {
      const current = await getSingleProductStock(params.productId, params.session);
      if (!current) {
        throw new Error("Product not found");
      }
      if (params.qty > current.onHand) {
        throw new Error(
          `Cannot remove ${params.qty} ${current.unit}. Only ${current.onHand} ${current.unit} currently on hand in godown.`
        );
      }
    }

    const movement = new StockMovement({
      productId: new mongoose.Types.ObjectId(params.productId),
      type: params.type,
      qty: Math.round(params.qty * 100) / 100,
      byUserId: new mongoose.Types.ObjectId(params.byUserId),
      orderId: params.orderId ? new mongoose.Types.ObjectId(params.orderId) : undefined,
      orderItemId: params.orderItemId,
      shipmentId: params.shipmentId ? new mongoose.Types.ObjectId(params.shipmentId) : undefined,
      note: params.note?.trim(),
      reason: params.reason?.trim(),
      at: new Date(),
    });

    await movement.save(params.session ? { session: params.session } : undefined);
    return movement;
  });
}

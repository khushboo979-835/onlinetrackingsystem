import mongoose, { Schema, Document, Model } from "mongoose";

export type StockMovementType =
  | "OPENING"
  | "PURCHASE"
  | "PRODUCTION"
  | "DISPATCH"
  | "RETURN"
  | "ADJUSTMENT_IN"
  | "ADJUSTMENT_OUT";

export interface IStockMovement extends Document {
  productId: mongoose.Types.ObjectId;
  type: StockMovementType;
  qty: number;
  orderId?: mongoose.Types.ObjectId;
  orderItemId?: string;
  shipmentId?: mongoose.Types.ObjectId;
  note?: string;
  reason?: string;
  byUserId: mongoose.Types.ObjectId;
  at: Date;
  createdAt: Date;
  updatedAt: Date;
}

const StockMovementSchema = new Schema<IStockMovement>(
  {
    productId: { 
      type: Schema.Types.ObjectId, 
      ref: "Product", 
      required: true, 
      index: true 
    },
    type: {
      type: String,
      enum: [
        "OPENING",
        "PURCHASE",
        "PRODUCTION",
        "DISPATCH",
        "RETURN",
        "ADJUSTMENT_IN",
        "ADJUSTMENT_OUT",
      ],
      required: true,
      index: true,
    },
    qty: { 
      type: Number, 
      required: true, 
      min: [0.001, "Quantity must be greater than zero"] 
    },
    orderId: { 
      type: Schema.Types.ObjectId, 
      ref: "Order", 
      index: true 
    },
    orderItemId: { type: String },
    shipmentId: { type: Schema.Types.ObjectId },
    note: { type: String, trim: true },
    reason: { type: String, trim: true },
    byUserId: { 
      type: Schema.Types.ObjectId, 
      ref: "User", 
      required: true 
    },
    at: { 
      type: Date, 
      default: Date.now, 
      index: true 
    },
  },
  {
    timestamps: true,
  }
);

// Never edit or delete; corrections are new movements
StockMovementSchema.pre("updateOne", function () {
  throw new Error("Stock movements are append-only and cannot be updated");
});
StockMovementSchema.pre("updateMany", function () {
  throw new Error("Stock movements are append-only and cannot be updated");
});
StockMovementSchema.pre("findOneAndDelete", function () {
  throw new Error("Stock movements are append-only and cannot be deleted");
});
StockMovementSchema.pre("deleteOne", function () {
  throw new Error("Stock movements are append-only and cannot be deleted");
});
StockMovementSchema.pre("deleteMany", function () {
  throw new Error("Stock movements are append-only and cannot be deleted");
});

const StockMovement: Model<IStockMovement> =
  mongoose.models.StockMovement ||
  mongoose.model<IStockMovement>("StockMovement", StockMovementSchema);

export { StockMovement };
export default StockMovement;

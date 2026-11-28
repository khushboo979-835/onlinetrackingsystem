import mongoose, { Schema, Document, Model } from "mongoose";

export type PaymentType = "ADVANCE" | "BALANCE" | "OTHER";
export type PaymentMode = "CASH" | "UPI" | "BANK" | "CHEQUE";

export interface IPayment extends Document {
  ownerId: mongoose.Types.ObjectId;
  orderId: mongoose.Types.ObjectId;
  type: PaymentType;
  amount: number;
  mode: PaymentMode;
  referenceNo?: string;
  receivedDate: Date;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentSchema = new Schema<IPayment>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    type: {
      type: String,
      enum: ["ADVANCE", "BALANCE", "OTHER"],
      required: true,
      default: "ADVANCE",
    },
    amount: { type: Number, required: true, min: 0.01 },
    mode: {
      type: String,
      enum: ["CASH", "UPI", "BANK", "CHEQUE"],
      required: true,
      default: "UPI",
    },
    referenceNo: { type: String, trim: true },
    receivedDate: { type: Date, default: Date.now, required: true },
    note: { type: String, trim: true },
  },
  { timestamps: true }
);

PaymentSchema.index({ orderId: 1, receivedDate: -1 });

export const Payment: Model<IPayment> =
  mongoose.models.Payment || mongoose.model<IPayment>("Payment", PaymentSchema);

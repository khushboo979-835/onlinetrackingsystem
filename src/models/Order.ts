import mongoose, { Schema, Document, Model } from "mongoose";

export type OrderStage = "QUOTATION" | "ADVANCE" | "MANUFACTURING" | "SHIPPING" | "DELIVERED";
export type OrderStatus = "OPEN" | "CANCELLED" | "LOST";

export interface IOrderItem {
  _id?: mongoose.Types.ObjectId;
  productId?: mongoose.Types.ObjectId | string;
  description: string;
  size?: string;
  hsn?: string;
  qty: number;
  unit: string;
  rate: number;
  gstPercent?: number;
  amount: number;
  producedQty?: number;
  readyQty?: number;
  dispatchedQty?: number;
  itemStatus?: "NOT_STARTED" | "IN_PRODUCTION" | "READY" | "PARTLY_DISPATCHED" | "DISPATCHED";
  productionNotes?: Array<{
    date: Date;
    qty: number;
    note: string;
    byUserId: mongoose.Types.ObjectId;
  }>;
}

export interface IStageDates {
  quotation?: Date;
  advance?: Date;
  manufacturing?: Date;
  shipping?: Date;
  delivered?: Date;
}

export interface IManufacturingInfo {
  progressPercent: number;
  startDate?: Date;
  readyDate?: Date;
  remarks?: string;
}

export interface IShippingInfo {
  transporter?: string;
  lrNumber?: string;
  vehicleNo?: string;
  dispatchDate?: Date;
  eta?: Date;
  freightPaidBy?: "PAID_BY_COMPANY" | "TO_PAY_CUSTOMER";
}

export interface IDeliveryInfo {
  deliveredDate?: Date;
  receivedBy?: string;
  remarks?: string;
}

export interface IOrder extends Document {
  ownerId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  quotationNo: string;
  quotationDate: Date;
  validTill?: Date;
  items: IOrderItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  gstPercent: number;
  gstAmount: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  freight: number;
  roundOff: number;
  grandTotal: number;
  stage: OrderStage;
  status: OrderStatus;
  cancelReason?: string;
  stageDates: IStageDates;
  manufacturing: IManufacturingInfo;
  shipping: IShippingInfo;
  delivery: IDeliveryInfo;
  invoiceNo?: string;
  invoiceDate?: Date;
  invoiceLocked?: boolean;
  version?: number;
  nextFollowUpDate?: Date;
  publicToken: string;
  publicEnabled: boolean;
  terms?: string;
  notes?: string;
  advanceRequiredPercent: number; // default 50
  scanSource?: {
    documentNo?: string;
    scannedAt?: Date;
    byUserId?: mongoose.Types.ObjectId;
  };
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    _id: { type: Schema.Types.ObjectId, default: () => new mongoose.Types.ObjectId() },
    productId: { type: Schema.Types.ObjectId, ref: "Product" },
    description: { type: String, required: true, trim: true },
    size: { type: String, trim: true },
    hsn: { type: String, default: "7308", trim: true },
    qty: { type: Number, required: true, min: 0.01 },
    unit: { type: String, default: "NOS", trim: true },
    rate: { type: Number, required: true, min: 0 },
    gstPercent: { type: Number, min: 0, max: 28 },
    amount: { type: Number, required: true, min: 0 },
    producedQty: { type: Number, default: 0 },
    readyQty: { type: Number, default: 0 },
    dispatchedQty: { type: Number, default: 0 },
    itemStatus: {
      type: String,
      enum: ["NOT_STARTED", "IN_PRODUCTION", "READY", "PARTLY_DISPATCHED", "DISPATCHED"],
      default: "NOT_STARTED",
    },
    productionNotes: [
      {
        date: { type: Date, default: Date.now },
        qty: { type: Number, required: true },
        note: { type: String, trim: true },
        byUserId: { type: Schema.Types.ObjectId, ref: "User" },
      },
    ],
  },
  { _id: true }
);

const OrderSchema = new Schema<IOrder>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
    quotationNo: { type: String, required: true, unique: true, uppercase: true, trim: true },
    quotationDate: { type: Date, default: Date.now, required: true },
    validTill: { type: Date },
    items: { type: [OrderItemSchema], required: true },
    subtotal: { type: Number, required: true, default: 0 },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    discountAmount: { type: Number, default: 0 },
    gstPercent: { type: Number, default: 18, min: 0, max: 28 },
    gstAmount: { type: Number, default: 0 },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    freight: { type: Number, default: 0, min: 0 },
    roundOff: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true, default: 0 },
    stage: {
      type: String,
      enum: ["QUOTATION", "ADVANCE", "MANUFACTURING", "SHIPPING", "DELIVERED"],
      default: "QUOTATION",
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["OPEN", "CANCELLED", "LOST"],
      default: "OPEN",
      required: true,
      index: true,
    },
    cancelReason: { type: String, trim: true },
    invoiceNo: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
    invoiceDate: { type: Date },
    invoiceLocked: { type: Boolean, default: false },
    version: { type: Number, default: 0 },
    stageDates: {
      quotation: { type: Date, default: Date.now },
      advance: { type: Date },
      manufacturing: { type: Date },
      shipping: { type: Date },
      delivered: { type: Date },
    },
    manufacturing: {
      progressPercent: { type: Number, default: 0, min: 0, max: 100 },
      startDate: { type: Date },
      readyDate: { type: Date },
      remarks: { type: String, trim: true },
    },
    shipping: {
      transporter: { type: String, trim: true },
      lrNumber: { type: String, trim: true },
      vehicleNo: { type: String, trim: true },
      dispatchDate: { type: Date },
      eta: { type: Date },
      freightPaidBy: { type: String, enum: ["PAID_BY_COMPANY", "TO_PAY_CUSTOMER"] },
    },
    delivery: {
      deliveredDate: { type: Date },
      receivedBy: { type: String, trim: true },
      remarks: { type: String, trim: true },
    },
    nextFollowUpDate: { type: Date, index: true },
    publicToken: { type: String, unique: true, sparse: true, index: true },
    publicEnabled: { type: Boolean, default: true },
    terms: { type: String, trim: true },
    notes: { type: String, trim: true },
    advanceRequiredPercent: { type: Number, default: 50, min: 0, max: 100 },
    scanSource: {
      documentNo: { type: String, trim: true },
      scannedAt: { type: Date },
      byUserId: { type: Schema.Types.ObjectId, ref: "User" },
    },
  },
  { timestamps: true }
);

OrderSchema.index({ ownerId: 1, stage: 1 });
OrderSchema.index({ ownerId: 1, nextFollowUpDate: 1 });
OrderSchema.index({ ownerId: 1, updatedAt: -1 });

export const Order: Model<IOrder> =
  mongoose.models.Order || mongoose.model<IOrder>("Order", OrderSchema);

export default Order;

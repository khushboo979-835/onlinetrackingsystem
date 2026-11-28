import mongoose, { Schema, Document, Model } from "mongoose";

export type ShipmentStatus = "DISPATCHED" | "IN_TRANSIT" | "DELIVERED";

export interface IShipmentItem {
  orderItemId: string;
  description: string;
  size?: string;
  unit: string;
  qty: number;
}

export interface IShipment extends Document {
  ownerId: mongoose.Types.ObjectId;
  orderId: mongoose.Types.ObjectId;
  shipmentNo: string;
  challanNo?: string;
  invoiceNo?: string;
  items: IShipmentItem[];
  transporter: string;
  lrNumber: string;
  vehicleNo?: string;
  driverName?: string;
  driverPhone?: string;
  dispatchDate: Date;
  eta?: Date;
  ewayBillNo?: string;
  freightAmount?: number;
  status: ShipmentStatus;
  deliveredDate?: Date;
  receivedBy?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ShipmentItemSchema = new Schema<IShipmentItem>(
  {
    orderItemId: { type: String, required: true },
    description: { type: String, required: true, trim: true },
    size: { type: String, trim: true },
    unit: { type: String, default: "NOS", trim: true },
    qty: { type: Number, required: true, min: 0.01 },
  },
  { _id: false }
);

const ShipmentSchema = new Schema<IShipment>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    shipmentNo: { type: String, required: true, unique: true, uppercase: true, trim: true },
    challanNo: { type: String, uppercase: true, trim: true, index: true },
    invoiceNo: { type: String, uppercase: true, trim: true },
    items: { type: [ShipmentItemSchema], required: true },
    transporter: { type: String, required: true, trim: true },
    lrNumber: { type: String, required: true, trim: true },
    vehicleNo: { type: String, uppercase: true, trim: true },
    driverName: { type: String, trim: true },
    driverPhone: { type: String, trim: true },
    dispatchDate: { type: Date, default: Date.now, required: true },
    eta: { type: Date },
    ewayBillNo: { type: String, trim: true },
    freightAmount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["DISPATCHED", "IN_TRANSIT", "DELIVERED"],
      default: "DISPATCHED",
      required: true,
      index: true,
    },
    deliveredDate: { type: Date },
    receivedBy: { type: String, trim: true },
    notes: { type: String, trim: true },
  },
  {
    timestamps: true,
  }
);

ShipmentSchema.index({ orderId: 1, dispatchDate: -1 });

export const Shipment: Model<IShipment> =
  mongoose.models.Shipment || mongoose.model<IShipment>("Shipment", ShipmentSchema);

export default Shipment;

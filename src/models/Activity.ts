import mongoose, { Schema, Document, Model } from "mongoose";

export interface IActivity extends Document {
  ownerId: mongoose.Types.ObjectId;
  orderId: mongoose.Types.ObjectId;
  action: string;
  fromStage?: string;
  toStage?: string;
  byUserId: mongoose.Types.ObjectId;
  meta?: Record<string, unknown>;
  at: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ActivitySchema = new Schema<IActivity>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    action: { type: String, required: true },
    fromStage: { type: String },
    toStage: { type: String },
    byUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    meta: { type: Schema.Types.Mixed },
    at: { type: Date, default: Date.now, required: true },
  },
  { timestamps: true }
);

ActivitySchema.index({ orderId: 1, at: -1 });

export const Activity: Model<IActivity> =
  mongoose.models.Activity || mongoose.model<IActivity>("Activity", ActivitySchema);

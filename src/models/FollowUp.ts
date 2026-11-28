import mongoose, { Schema, Document, Model } from "mongoose";

export type FollowUpMode = "CALL" | "WHATSAPP" | "VISIT" | "EMAIL";

export interface IFollowUp extends Document {
  ownerId: mongoose.Types.ObjectId;
  orderId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  doneAt: Date;
  mode: FollowUpMode;
  note: string;
  outcome?: string;
  nextDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const FollowUpSchema = new Schema<IFollowUp>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
    doneAt: { type: Date, default: Date.now, required: true },
    mode: {
      type: String,
      enum: ["CALL", "WHATSAPP", "VISIT", "EMAIL"],
      default: "CALL",
      required: true,
    },
    note: { type: String, required: true, trim: true },
    outcome: { type: String, trim: true },
    nextDate: { type: Date },
  },
  { timestamps: true }
);

FollowUpSchema.index({ orderId: 1, doneAt: -1 });
FollowUpSchema.index({ ownerId: 1, nextDate: 1 });

export const FollowUp: Model<IFollowUp> =
  mongoose.models.FollowUp || mongoose.model<IFollowUp>("FollowUp", FollowUpSchema);

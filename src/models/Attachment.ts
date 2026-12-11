import mongoose, { Schema, Document, Model } from "mongoose";

export type AttachmentKind =
  | "PHOTO"
  | "PDF"
  | "BILTY"
  | "PAYMENT_PROOF"
  | "POD"
  | "PARTY_DOCUMENT"
  | "OTHER";

export interface IAttachment extends Document {
  ownerId: mongoose.Types.ObjectId;
  orderId: mongoose.Types.ObjectId;
  shipmentId?: mongoose.Types.ObjectId;
  stage: string;
  kind: AttachmentKind;
  url: string;
  publicId: string;
  resourceType: string;
  caption?: string;
  visibleToCustomer: boolean;
  uploadedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AttachmentSchema = new Schema<IAttachment>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    shipmentId: { type: Schema.Types.ObjectId, ref: "Shipment" },
    stage: { type: String, required: true },
    kind: {
      type: String,
      enum: ["PHOTO", "PDF", "BILTY", "PAYMENT_PROOF", "POD", "PARTY_DOCUMENT", "OTHER"],
      default: "PHOTO",
      required: true,
    },
    url: { type: String, required: true },
    publicId: { type: String, required: true },
    resourceType: { type: String, default: "image" },
    caption: { type: String, trim: true },
    visibleToCustomer: { type: Boolean, default: false },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

AttachmentSchema.index({ orderId: 1, stage: 1 });
AttachmentSchema.index({ orderId: 1, visibleToCustomer: 1 });

export const Attachment: Model<IAttachment> =
  mongoose.models.Attachment || mongoose.model<IAttachment>("Attachment", AttachmentSchema);

import mongoose, { Schema, Document, Model } from "mongoose";

export interface ICustomer extends Document {
  ownerId: mongoose.Types.ObjectId;
  name: string;
  contactPerson?: string;
  phone: string; // normalized 10-digit
  whatsapp?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstin?: string;
  notes?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerSchema = new Schema<ICustomer>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    contactPerson: { type: String, trim: true },
    phone: { type: String, required: true, trim: true },
    whatsapp: { type: String, trim: true },
    email: { type: String, lowercase: true, trim: true },
    address: { type: String, trim: true },
    city: { type: String, trim: true, index: true },
    state: { type: String, trim: true },
    pincode: { type: String, trim: true },
    gstin: { type: String, uppercase: true, trim: true },
    notes: { type: String, trim: true },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true }
);

// Compound unique index on ownerId + normalized phone to prevent duplicate parties per staff
CustomerSchema.index({ ownerId: 1, phone: 1 }, { unique: true });
CustomerSchema.index({ ownerId: 1, name: 1 });

// Full text search index
CustomerSchema.index({
  name: "text",
  contactPerson: "text",
  phone: "text",
  gstin: "text",
  city: "text",
});

export const Customer: Model<ICustomer> =
  mongoose.models.Customer || mongoose.model<ICustomer>("Customer", CustomerSchema);

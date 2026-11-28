import mongoose, { Schema, Document, Model } from "mongoose";

export interface ISettings extends Document {
  companyName: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstin: string;
  phone: string;
  email: string;
  logoUrl?: string;
  bankName: string;
  accountNo: string;
  ifsc: string;
  branch: string;
  upiId?: string;
  quotationTerms: string;
  invoiceTerms: string;
  defaultGstPercent: number;
  advanceRequiredPercent: number;
  freightGstMode: "INCLUDED" | "EXCLUDED";
  scanDailyLimitPerUser: number;
  invoicePrefix: string;
  quotationPrefix: string;
  createdAt: Date;
  updatedAt: Date;
}

const SettingsSchema = new Schema<ISettings>(
  {
    companyName: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
    city: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    pincode: { type: String, default: "", trim: true },
    gstin: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true },
    logoUrl: { type: String, default: "", trim: true },
    bankName: { type: String, default: "", trim: true },
    accountNo: { type: String, default: "", trim: true },
    ifsc: { type: String, default: "", trim: true },
    branch: { type: String, default: "", trim: true },
    upiId: { type: String, default: "", trim: true },
    quotationTerms: {
      type: String,
      default:
        "1. Rates are valid for 7 days from quotation date.\n2. 50% advance along with confirmed order.\n3. Balance payment before dispatch.\n4. Freight charges extra at actuals unless specified.",
    },
    invoiceTerms: {
      type: String,
      default:
        "1. Goods once sold will not be taken back.\n2. Interest @18% p.a. will be charged if bill is not paid within due date.\n3. Subject to local jurisdiction only.",
    },
    defaultGstPercent: { type: Number, default: 18, min: 0, max: 100 },
    advanceRequiredPercent: { type: Number, default: 50, min: 0, max: 100 },
    freightGstMode: { type: String, enum: ["INCLUDED", "EXCLUDED"], default: "EXCLUDED" },
    scanDailyLimitPerUser: { type: Number, default: 30, min: 1 },
    invoicePrefix: { type: String, default: "INV", trim: true },
    quotationPrefix: { type: String, default: "QT", trim: true },
  },
  { timestamps: true }
);

export const Settings: Model<ISettings> =
  mongoose.models.Settings || mongoose.model<ISettings>("Settings", SettingsSchema);

/**
 * Returns the company Settings document, creating a default one if none exists.
 */
export async function getOrInitializeSettings(): Promise<ISettings> {
  let doc = await Settings.findOne();
  if (!doc) {
    doc = await Settings.create({});
  }
  return doc;
}

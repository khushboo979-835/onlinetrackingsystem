import mongoose, { Schema, Document, Model } from "mongoose";

export type ProductUnit = "NOS" | "KG" | "MTR" | "SET" | "SQM";
export type ProductCategory = "FINISHED" | "RAW";

export interface IProduct extends Document {
  name: string;
  sku: string;
  size?: string;
  hsn: string;
  unit: ProductUnit;
  category: ProductCategory;
  defaultRate: number;
  gstPercent: number;
  minStockLevel: number;
  openingStock: number;
  godownLocation?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ProductSchema = new Schema<IProduct>(
  {
    name: { type: String, required: true, trim: true },
    sku: { 
      type: String, 
      required: true, 
      unique: true, 
      uppercase: true, 
      trim: true,
      index: true 
    },
    size: { type: String, trim: true },
    hsn: { type: String, default: "7308", trim: true },
    unit: { 
      type: String, 
      enum: ["NOS", "KG", "MTR", "SET", "SQM"], 
      default: "NOS",
      trim: true 
    },
    category: { 
      type: String, 
      enum: ["FINISHED", "RAW"], 
      default: "FINISHED",
      index: true 
    },
    defaultRate: { type: Number, default: 0, min: 0 },
    gstPercent: { type: Number, default: 18, min: 0 },
    minStockLevel: { type: Number, default: 0, min: 0 },
    openingStock: { type: Number, default: 0, min: 0 },
    godownLocation: { type: String, trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
  }
);

ProductSchema.index({ name: "text", sku: "text", size: "text", hsn: "text" });

const Product: Model<IProduct> =
  mongoose.models.Product || mongoose.model<IProduct>("Product", ProductSchema);

export { Product };
export default Product;

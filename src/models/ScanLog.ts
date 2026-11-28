import mongoose, { Schema, Document, Model } from "mongoose";

export interface IScanLog extends Document {
  userId: mongoose.Types.ObjectId;
  status: "SUCCESS" | "FAILED";
  fileUrl: string;
  tokens?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  errorMessage?: string;
  at: Date;
}

const ScanLogSchema = new Schema<IScanLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: { type: String, enum: ["SUCCESS", "FAILED"], required: true },
    fileUrl: { type: String, required: true },
    tokens: {
      promptTokens: { type: Number },
      completionTokens: { type: Number },
      totalTokens: { type: Number },
    },
    errorMessage: { type: String },
    at: { type: Date, default: Date.now, index: true },
  },
  {
    timestamps: false,
  }
);

// Compound index for daily rate-limiting lookups
ScanLogSchema.index({ userId: 1, status: 1, at: 1 });

export const ScanLog: Model<IScanLog> =
  mongoose.models.ScanLog || mongoose.model<IScanLog>("ScanLog", ScanLogSchema);

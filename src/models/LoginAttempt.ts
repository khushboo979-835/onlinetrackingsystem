import mongoose, { Schema, Document, Model } from "mongoose";

export interface ILoginAttempt extends Document {
  email: string;
  attempts: number;
  lockedUntil?: Date;
  lastAttemptAt: Date;
}

const LoginAttemptSchema = new Schema<ILoginAttempt>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    attempts: { type: Number, default: 0 },
    lockedUntil: { type: Date },
    lastAttemptAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const LoginAttempt: Model<ILoginAttempt> =
  mongoose.models.LoginAttempt || mongoose.model<ILoginAttempt>("LoginAttempt", LoginAttemptSchema);

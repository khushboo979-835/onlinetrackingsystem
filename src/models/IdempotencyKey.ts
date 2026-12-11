import mongoose, { Schema, Document, Model } from "mongoose";

export interface IIdempotencyKey extends Document {
  key: string;
  userId: string;
  scope: string;
  statusCode: number;
  body: Record<string, unknown>;
  createdAt: Date;
}

const IdempotencyKeySchema = new Schema<IIdempotencyKey>({
  key: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  scope: { type: String, required: true },
  statusCode: { type: Number, required: true, default: 200 },
  body: { type: Schema.Types.Mixed, required: true },
  createdAt: { type: Date, default: Date.now, expires: 86400 },
});

export const IdempotencyKey: Model<IIdempotencyKey> =
  mongoose.models.IdempotencyKey ||
  mongoose.model<IIdempotencyKey>("IdempotencyKey", IdempotencyKeySchema);

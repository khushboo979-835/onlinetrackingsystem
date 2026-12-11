import mongoose from "mongoose";
import dns from "dns";

// Pre-register all models to avoid MissingSchemaError during populate in serverless routes
import "@/models/User";
import "@/models/Customer";
import "@/models/Order";
import "@/models/Payment";
import "@/models/FollowUp";
import "@/models/Activity";
import "@/models/Attachment";
import "@/models/Counter";
import "@/models/LoginAttempt";
import "@/models/Settings";
import "@/models/Product";
import "@/models/StockMovement";
import "@/models/Shipment";
import "@/models/ScanLog";
import "@/models/IdempotencyKey";

try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var mongooseCache: MongooseCache | undefined;
}

let cached: MongooseCache = global.mongooseCache || { conn: null, promise: null };

if (!cached) {
  cached = global.mongooseCache = { conn: null, promise: null };
}

export async function connectDB(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("Please define the MONGODB_URI environment variable inside .env.local");
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const opts = {
      bufferCommands: true,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
    };

    cached.promise = mongoose.connect(uri, opts).then((mongooseInstance) => {
      return mongooseInstance;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  global.mongooseCache = cached;
  return cached.conn;
}

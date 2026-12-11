import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import dns from "dns";
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

import mongoose from "mongoose";
import readline from "readline";

// Import all operational business models that should be wiped
import { Customer } from "../src/models/Customer";
import { Order } from "../src/models/Order";
import { Payment } from "../src/models/Payment";
import { Shipment } from "../src/models/Shipment";
import { Product } from "../src/models/Product";
import { StockMovement } from "../src/models/StockMovement";
import { FollowUp } from "../src/models/FollowUp";
import { Activity } from "../src/models/Activity";
import { Attachment } from "../src/models/Attachment";
import { Counter } from "../src/models/Counter";
import { LoginAttempt } from "../src/models/LoginAttempt";
import { ScanLog } from "../src/models/ScanLog";

async function promptConfirmation(): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(
      '\n⚠️  WARNING: This will permanently delete ALL business data (Orders, Customers, Payments, Shipments, Products, Stock Movements, Follow-ups, Attachments, ScanLogs, Counters).\nUsers and Company Settings will NOT be deleted.\nTo proceed, type exactly "DELETE ALL DATA": ',
      (answer) => {
        rl.close();
        resolve(answer.trim());
      }
    );
  });
}

async function resetData() {
  const isForce = process.argv.includes("--force");
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";

  if (isProd && !isForce) {
    console.error("❌ Refusing to reset data in production without --force argument.");
    process.exit(1);
  }

  if (!isForce) {
    const confirmation = await promptConfirmation();
    if (confirmation !== "DELETE ALL DATA") {
      console.log("❌ Confirmation mismatch. Aborting data reset.");
      process.exit(0);
    }
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("❌ MONGODB_URI is not defined.");
    process.exit(1);
  }

  console.log("Connecting to database...");
  await mongoose.connect(uri);

  console.log("Purging all business data...");

  const [
    ordersRes,
    custRes,
    payRes,
    shipRes,
    prodRes,
    moveRes,
    followRes,
    actRes,
    attRes,
    scanRes,
    countRes,
    logAttRes,
  ] = await Promise.all([
    Order.deleteMany({}),
    Customer.deleteMany({}),
    Payment.deleteMany({}),
    Shipment.deleteMany({}),
    Product.deleteMany({}),
    StockMovement.deleteMany({}),
    FollowUp.deleteMany({}),
    Activity.deleteMany({}),
    Attachment.deleteMany({}),
    ScanLog.deleteMany({}),
    Counter.deleteMany({}),
    LoginAttempt.deleteMany({}),
  ]);

  console.log("✅ Business data purged successfully:");
  console.log(`   - Orders deleted: ${ordersRes.deletedCount}`);
  console.log(`   - Customers deleted: ${custRes.deletedCount}`);
  console.log(`   - Payments deleted: ${payRes.deletedCount}`);
  console.log(`   - Shipments deleted: ${shipRes.deletedCount}`);
  console.log(`   - Products deleted: ${prodRes.deletedCount}`);
  console.log(`   - Stock movements deleted: ${moveRes.deletedCount}`);
  console.log(`   - Follow-ups deleted: ${followRes.deletedCount}`);
  console.log(`   - Activities deleted: ${actRes.deletedCount}`);
  console.log(`   - Attachments deleted: ${attRes.deletedCount}`);
  console.log(`   - Scan logs deleted: ${scanRes.deletedCount}`);
  console.log(`   - Counters reset: ${countRes.deletedCount}`);
  console.log(`   - Login attempts cleared: ${logAttRes.deletedCount}`);

  await mongoose.disconnect();
  console.log("Database disconnected. System is clean and ready for real data.");
}

resetData().catch((err) => {
  console.error("Error running reset-data:", err);
  process.exit(1);
});

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import dns from "dns";
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { User } from "../src/models/User";

async function wipeDummyData() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("❌ MONGODB_URI is not defined.");
    process.exit(1);
  }

  console.log("Connecting to MongoDB Atlas...");
  await mongoose.connect(uri);

  console.log("Cleaning all dummy business data...");

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Database handle not available");
  }

  // 1. Ensure Super Admin is preserved or restored
  let admin = await User.findOne({ role: "admin" });
  if (!admin) {
    const passwordHash = await bcrypt.hash("Admin@123456", 10);
    admin = await User.create({
      name: "Super Admin",
      email: "admin@mahavirsteel.com",
      passwordHash,
      role: "admin",
      isActive: true,
      mustChangePassword: false,
    });
    console.log("✅ Super Admin created: admin@mahavirsteel.com / Admin@123456");
  } else {
    // Reset password & unlocks to ensure admin can log in seamlessly
    const passwordHash = await bcrypt.hash("Admin@123456", 10);
    admin.passwordHash = passwordHash;
    admin.failedLogins = 0;
    admin.lockedUntil = undefined;
    admin.isActive = true;
    admin.mustChangePassword = false;
    await admin.save();
    console.log(`✅ Super Admin preserved: ${admin.email} (Password: Admin@123456)`);
  }

  // 2. Remove all demo staff users
  const staffDeleteRes = await User.deleteMany({ role: "staff" });
  console.log(`✅ Removed ${staffDeleteRes.deletedCount} demo staff account(s).`);

  // 3. Purge all operational business collections using raw MongoDB driver to bypass schema hooks
  const collectionsToClear = [
    "customers",
    "orders",
    "payments",
    "shipments",
    "products",
    "stockmovements",
    "followups",
    "activities",
    "attachments",
    "counters",
    "loginattempts",
    "scanlogs",
  ];

  for (const collName of collectionsToClear) {
    try {
      const res = await db.collection(collName).deleteMany({});
      console.log(`✅ Cleared collection '${collName}': ${res.deletedCount} items deleted.`);
    } catch (err: unknown) {
      console.warn(`Notice for collection '${collName}':`, (err as Error).message);
    }
  }

  await mongoose.disconnect();
  console.log("\n🎉 COMPLETE: All dummy data has been completely erased!");
  console.log("The database is now 100% clean and ready for real data entry from scratch.");
  console.log("Admin Login: admin@mahavirsteel.com | Password: Admin@123456");
}

wipeDummyData().catch((err) => {
  console.error("Wipe data error:", err);
  process.exit(1);
});

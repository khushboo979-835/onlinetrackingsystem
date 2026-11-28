import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import dns from "dns";
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import readline from "readline";
import { User } from "../src/models/User";

function askQuestion(query: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(query, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

async function seedAdmin() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI environment variable is missing.");
    process.exit(1);
  }

  let email = process.env.ADMIN_EMAIL;
  let password = process.env.ADMIN_PASSWORD;
  let name = process.env.ADMIN_NAME;

  if (!email) {
    email = await askQuestion("Enter Admin Email (e.g. admin@company.com): ");
  }
  if (!password) {
    password = await askQuestion("Enter Admin Password (min 8 chars): ");
  }
  if (!name) {
    name = "Company Admin";
  }

  email = email.toLowerCase().trim();

  if (!email || !password || password.length < 8) {
    console.error("❌ Valid email and password (minimum 8 characters) are required.");
    process.exit(1);
  }

  console.log(`Connecting to database...`);
  await mongoose.connect(uri);

  const existing = await User.findOne({ email });
  if (existing) {
    console.log(`Admin user already exists: ${email}`);
    await mongoose.disconnect();
    process.exit(0);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const admin = await User.create({
    name,
    email,
    passwordHash,
    role: "admin",
    isActive: true,
    mustChangePassword: false,
  });

  console.log(`✅ Admin user created successfully:`);
  console.log(`   ID: ${admin._id}`);
  console.log(`   Email: ${email}`);
  console.log(`   Role: admin`);

  await mongoose.disconnect();
}

seedAdmin().catch((err) => {
  console.error("Failed to seed admin:", err);
  process.exit(1);
});

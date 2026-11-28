import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import dns from "dns";
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { User } from "../src/models/User";
import { Customer } from "../src/models/Customer";
import { Order } from "../src/models/Order";
import { Payment } from "../src/models/Payment";
import { FollowUp } from "../src/models/FollowUp";
import { Activity } from "../src/models/Activity";
import { Attachment } from "../src/models/Attachment";
import { Settings } from "../src/models/Settings";
import { Product } from "../src/models/Product";
import { StockMovement } from "../src/models/StockMovement";
import { Shipment } from "../src/models/Shipment";
import { calculateOrderTotals } from "../src/lib/totals";
import { getNextQuotationNo } from "../src/lib/counters";

async function seedDemo() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is missing in .env.local");
    process.exit(1);
  }

  console.log(`Connecting to MongoDB...`);
  await mongoose.connect(uri);

  console.log("Cleaning up previous demo data...");
  await Shipment.deleteMany({ challanNo: { $in: ["CH/2526/0001", "CH/2526/0002"] } });
  await Shipment.deleteMany({ shipmentNo: { $in: ["1", "CH/2526/0001", "CH/2526/0002"] } });
  // Clear demo users & related records
  const demoEmails = [
    "ramesh@mahavirsteel.com",
    "suresh@mahavirsteel.com",
  ];

  const existingDemoUsers = await User.find({ email: { $in: demoEmails } });
  const demoUserIds = existingDemoUsers.map((u) => u._id);

  if (demoUserIds.length > 0) {
    await Promise.all([
      Customer.deleteMany({ ownerId: { $in: demoUserIds } }),
      Order.deleteMany({ ownerId: { $in: demoUserIds } }),
      Payment.deleteMany({ ownerId: { $in: demoUserIds } }),
      Shipment.deleteMany({ ownerId: { $in: demoUserIds } }),
      FollowUp.deleteMany({ ownerId: { $in: demoUserIds } }),
      Activity.deleteMany({ ownerId: { $in: demoUserIds } }),
      Attachment.deleteMany({ ownerId: { $in: demoUserIds } }),
      User.deleteMany({ _id: { $in: demoUserIds } }),
    ]);
  }

  // Ensure Company Settings exist
  const existingSettings = await Settings.findOne();
  if (!existingSettings) {
    console.log("Creating default Company Settings...");
    await Settings.create({
      companyName: "Mahavir Steel & Scaffolding Industries",
      phone: "+91 98765 43210",
      email: "info@mahavirsteel.com",
      address: "Plot 88, Phase 2, Industrial Area",
      city: "Panchkula",
      state: "Haryana",
      pincode: "134113",
      gstin: "06AABCM9876C1Z2",
      bankName: "HDFC Bank",
      accountNo: "50200012345678",
      ifsc: "HDFC0001234",
      branch: "Industrial Area, Panchkula",
      upiId: "mahavirsteel@hdfcbank",
      quotationTerms: "1. 50% advance along with confirmed order.\n2. GST 18% extra as applicable.\n3. Freight extra at actuals.\n4. Delivery within 7-10 working days.",
      invoiceTerms: "1. Goods once sold will not be taken back.\n2. Interest @ 18% p.a. will be charged if payment is delayed beyond 15 days.",
      defaultGstPercent: 18,
      advanceRequiredPercent: 50,
      freightGstMode: "INCLUDED",
      scanDailyLimitPerUser: 30,
      invoicePrefix: "INV",
      quotationPrefix: "QT",
    });
  }

  // Ensure Admin User exists
  console.log("Ensuring Admin user exists...");
  let adminUser = await User.findOne({ email: "admin@mahavirsteel.com" });
  const adminPasswordHash = await bcrypt.hash("Admin@123456", 10);
  if (!adminUser) {
    adminUser = await User.create({
      name: "Super Admin",
      email: "admin@mahavirsteel.com",
      passwordHash: adminPasswordHash,
      role: "admin",
      isActive: true,
      mustChangePassword: false,
    });
    console.log(`✅ Admin created: ${adminUser.email} / Admin@123456`);
  } else {
    adminUser.passwordHash = adminPasswordHash;
    adminUser.failedLogins = 0;
    adminUser.lockedUntil = undefined;
    adminUser.isActive = true;
    await adminUser.save();
    console.log(`✅ Admin verified: ${adminUser.email} / Admin@123456`);
  }

  // Ensure Godown Products exist
  const existingProductsCount = await Product.countDocuments();
  if (existingProductsCount === 0) {
    console.log("Creating master Godown products & opening stock...");
    const productsData = [
      {
        sku: "SP-900X600",
        name: "Shuttering Plate 900x600 mm (2.5mm MS)",
        size: "900x600 mm",
        hsn: "7308",
        unit: "NOS",
        category: "FINISHED",
        defaultRate: 450,
        minStockLevel: 50,
        openingStock: 200,
        godownLocation: "Bay A-1",
      },
      {
        sku: "SP-1200X600",
        name: "Shuttering Plate 1200x600 mm (2.5mm MS)",
        size: "1200x600 mm",
        hsn: "7308",
        unit: "NOS",
        category: "FINISHED",
        defaultRate: 580,
        minStockLevel: 50,
        openingStock: 150,
        godownLocation: "Bay A-2",
      },
      {
        sku: "PROP-3M",
        name: "Adjustable Steel Telescopic Prop 2.0m - 3.5m",
        size: "2.0m - 3.5m",
        hsn: "7308",
        unit: "NOS",
        category: "FINISHED",
        defaultRate: 850,
        minStockLevel: 40,
        openingStock: 120,
        godownLocation: "Rack B-3",
      },
      {
        sku: "CUPLOCK-3M",
        name: "Cuplock Standard Vertical 3.0 m",
        size: "3.0 m",
        hsn: "7308",
        unit: "NOS",
        category: "FINISHED",
        defaultRate: 620,
        minStockLevel: 30,
        openingStock: 100,
        godownLocation: "Bay C-1",
      },
    ];

    for (const p of productsData) {
      const prod = await Product.create(p);
      await StockMovement.create({
        productId: prod._id,
        type: "OPENING",
        qty: p.openingStock,
        byUserId: adminUser._id,
        note: "Initial opening stock migrated",
        at: new Date(),
      });
    }
  }

  // 1. Create 2 Staff Users
  console.log("Creating 2 staff users...");
  const passwordHash = await bcrypt.hash("Staff@123456", 10);

  const staff1 = await User.create({
    name: "Ramesh Kumar",
    email: "ramesh@mahavirsteel.com",
    passwordHash,
    role: "staff",
    isActive: true,
  });

  const staff2 = await User.create({
    name: "Suresh Sharma",
    email: "suresh@mahavirsteel.com",
    passwordHash,
    role: "staff",
    isActive: true,
  });

  console.log(`✅ Staff 1: ${staff1.name} (${staff1.email})`);
  console.log(`✅ Staff 2: ${staff2.name} (${staff2.email})`);

  // 2. Create 5 Customers
  console.log("Creating 5 parties across North India...");
  const customers = await Promise.all([
    // Staff 1 Customers
    Customer.create({
      ownerId: staff1._id,
      name: "Gupta Builders & Promoters",
      contactPerson: "Ashok Gupta",
      phone: "9814012345",
      whatsapp: "9814012345",
      email: "ashok@guptabuilders.com",
      address: "Plot 105, Sector 82, JLPL Industrial Area",
      city: "Mohali",
      state: "Punjab",
      pincode: "140308",
      gstin: "03AABCG1234F1Z1",
      notes: "Large commercial project in Aerocity. Regular customer.",
    }),
    Customer.create({
      ownerId: staff1._id,
      name: "Apex Infra Projects Ltd",
      contactPerson: "Vipin Malik",
      phone: "9872054321",
      whatsapp: "9872054321",
      email: "vipin@apexinfra.in",
      address: "SCO 45, Sector 11",
      city: "Panchkula",
      state: "Haryana",
      pincode: "134109",
      gstin: "06AABCA5678B1Z2",
      notes: "Highway bridge project. Needs heavy duty shuttering plates.",
    }),
    Customer.create({
      ownerId: staff1._id,
      name: "Himachal Steel Fabricators",
      contactPerson: "Sunil Verma",
      phone: "9418067890",
      whatsapp: "9418067890",
      email: "verma@himachalsteel.com",
      address: "Industrial Area Phase 2",
      city: "Baddi",
      state: "Himachal Pradesh",
      pincode: "173205",
      gstin: "02AABCH9012C1Z3",
      notes: "Prompt payment, high volume cuplock orders.",
    }),

    // Staff 2 Customers
    Customer.create({
      ownerId: staff2._id,
      name: "Modern Construction Co",
      contactPerson: "Gurpreet Singh",
      phone: "9888011223",
      whatsapp: "9888011223",
      email: "gurpreet@modernconst.com",
      address: "GT Road Near Bypass",
      city: "Ludhiana",
      state: "Punjab",
      pincode: "141001",
      gstin: "03AABCM3456D1Z4",
      notes: "Residential towers project.",
    }),
    Customer.create({
      ownerId: staff2._id,
      name: "Shree Ram Scaffolding Works",
      contactPerson: "Rakesh Aggarwal",
      phone: "9815044556",
      whatsapp: "9815044556",
      email: "rakesh@shreeramscaff.com",
      address: "Timber Market, Sector 26",
      city: "Chandigarh",
      state: "Chandigarh",
      pincode: "160019",
      gstin: "04AABCS7890E1Z5",
      notes: "Rental supplier, buys props and jacks regularly.",
    }),
  ]);

  console.log(`✅ 5 Customers created.`);

  // 3. Create 8 Orders at Various Stages
  console.log("Generating 8 demo orders across all stages...");
  const now = new Date();

  // Helper date creators
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);
  const daysAhead = (d: number) => new Date(now.getTime() + d * 24 * 60 * 60 * 1000);

  // Order 1: QUOTATION Stage (Staff 1, Late Follow-up)
  const qno1 = await getNextQuotationNo();
  const totals1 = calculateOrderTotals(
    [
      { description: "Shuttering Plate 900x600 mm", size: "900x600 mm", qty: 200, unit: "NOS", rate: 450 },
      { description: "Cuplock Standard 3.0 m", size: "3.0 m", qty: 100, unit: "NOS", rate: 620 },
    ],
    5,
    18,
    2000
  );
  await Order.create({
    ownerId: staff1._id,
    customerId: customers[0]._id,
    quotationNo: qno1,
    quotationDate: daysAgo(5),
    validTill: daysAhead(10),
    items: totals1.items,
    subtotal: totals1.subtotal,
    discountPercent: totals1.discountPercent,
    discountAmount: totals1.discountAmount,
    gstPercent: totals1.gstPercent,
    gstAmount: totals1.gstAmount,
    freight: totals1.freight,
    roundOff: totals1.roundOff,
    grandTotal: totals1.grandTotal,
    stage: "QUOTATION",
    status: "OPEN",
    stageDates: { quotation: daysAgo(5) },
    nextFollowUpDate: daysAgo(2), // Late follow-up!
    publicToken: crypto.randomBytes(32).toString("hex"),
    publicEnabled: true,
  });

  // Order 2: QUOTATION Stage (Staff 2, Today's Follow-up)
  const qno2 = await getNextQuotationNo();
  const totals2 = calculateOrderTotals(
    [
      { description: "Adjustable Prop 2.0m - 3.5m", size: "2.0-3.5 m", qty: 150, unit: "NOS", rate: 850 },
      { description: "U-Head Jack 450 mm", size: "450 mm", qty: 150, unit: "NOS", rate: 260 },
    ],
    0,
    18,
    1500
  );
  await Order.create({
    ownerId: staff2._id,
    customerId: customers[3]._id,
    quotationNo: qno2,
    quotationDate: daysAgo(2),
    validTill: daysAhead(13),
    items: totals2.items,
    subtotal: totals2.subtotal,
    discountPercent: totals2.discountPercent,
    discountAmount: totals2.discountAmount,
    gstPercent: totals2.gstPercent,
    gstAmount: totals2.gstAmount,
    freight: totals2.freight,
    roundOff: totals2.roundOff,
    grandTotal: totals2.grandTotal,
    stage: "QUOTATION",
    status: "OPEN",
    stageDates: { quotation: daysAgo(2) },
    nextFollowUpDate: now, // Today's follow-up!
    publicToken: crypto.randomBytes(32).toString("hex"),
    publicEnabled: true,
  });

  // Order 3: ADVANCE Stage (Staff 1, Advance received)
  const qno3 = await getNextQuotationNo();
  const totals3 = calculateOrderTotals(
    [
      { description: "Shuttering Plate 1200x600 mm", size: "1200x600 mm", qty: 100, unit: "NOS", rate: 580 },
      { description: "Cuplock Ledger 1.5 m", size: "1.5 m", qty: 200, unit: "NOS", rate: 310 },
    ],
    0,
    18,
    2500
  );
  const ord3 = await Order.create({
    ownerId: staff1._id,
    customerId: customers[1]._id,
    quotationNo: qno3,
    quotationDate: daysAgo(8),
    validTill: daysAhead(7),
    items: totals3.items,
    subtotal: totals3.subtotal,
    discountPercent: totals3.discountPercent,
    discountAmount: totals3.discountAmount,
    gstPercent: totals3.gstPercent,
    gstAmount: totals3.gstAmount,
    freight: totals3.freight,
    roundOff: totals3.roundOff,
    grandTotal: totals3.grandTotal,
    stage: "ADVANCE",
    status: "OPEN",
    stageDates: { quotation: daysAgo(8), advance: daysAgo(3) },
    nextFollowUpDate: daysAhead(2),
    publicToken: crypto.randomBytes(32).toString("hex"),
    publicEnabled: true,
  });
  await Payment.create({
    ownerId: staff1._id,
    orderId: ord3._id,
    type: "ADVANCE",
    amount: 50000,
    mode: "BANK",
    referenceNo: "HDFC982341209",
    receivedDate: daysAgo(3),
    note: "RTGS transfer received for advance.",
  });

  // Order 4: ADVANCE Stage (Staff 2, Late Follow-up)
  const qno4 = await getNextQuotationNo();
  const totals4 = calculateOrderTotals(
    [{ description: "Heavy Duty Shuttering Plate 900x600", size: "900x600", qty: 300, unit: "NOS", rate: 490 }],
    0,
    18,
    3000
  );
  const ord4 = await Order.create({
    ownerId: staff2._id,
    customerId: customers[4]._id,
    quotationNo: qno4,
    quotationDate: daysAgo(10),
    validTill: daysAhead(5),
    items: totals4.items,
    subtotal: totals4.subtotal,
    discountPercent: totals4.discountPercent,
    discountAmount: totals4.discountAmount,
    gstPercent: totals4.gstPercent,
    gstAmount: totals4.gstAmount,
    freight: totals4.freight,
    roundOff: totals4.roundOff,
    grandTotal: totals4.grandTotal,
    stage: "ADVANCE",
    status: "OPEN",
    stageDates: { quotation: daysAgo(10), advance: daysAgo(4) },
    nextFollowUpDate: daysAgo(1), // Late follow-up!
    publicToken: crypto.randomBytes(32).toString("hex"),
    publicEnabled: true,
  });
  await Payment.create({
    ownerId: staff2._id,
    orderId: ord4._id,
    type: "ADVANCE",
    amount: 70000,
    mode: "UPI",
    referenceNo: "UPI/321876541209",
    receivedDate: daysAgo(4),
    note: "Advance payment via UPI.",
  });

  // Order 5: MANUFACTURING Stage (Staff 1, 60% progress)
  const qno5 = await getNextQuotationNo();
  const totals5 = calculateOrderTotals(
    [
      { description: "Cuplock Standard 3.0 m", size: "3.0 m", qty: 250, unit: "NOS", rate: 620 },
      { description: "Cuplock Ledger 1.5 m", size: "1.5 m", qty: 400, unit: "NOS", rate: 310 },
    ],
    3,
    18,
    4000
  );
  const ord5 = await Order.create({
    ownerId: staff1._id,
    customerId: customers[2]._id,
    quotationNo: qno5,
    quotationDate: daysAgo(15),
    validTill: daysAhead(2),
    items: totals5.items,
    subtotal: totals5.subtotal,
    discountPercent: totals5.discountPercent,
    discountAmount: totals5.discountAmount,
    gstPercent: totals5.gstPercent,
    gstAmount: totals5.gstAmount,
    freight: totals5.freight,
    roundOff: totals5.roundOff,
    grandTotal: totals5.grandTotal,
    stage: "MANUFACTURING",
    status: "OPEN",
    stageDates: { quotation: daysAgo(15), advance: daysAgo(12), manufacturing: daysAgo(8) },
    manufacturing: {
      progressPercent: 60,
      startDate: daysAgo(8),
      readyDate: daysAhead(4),
      remarks: "Pipe cutting and cup welding underway.",
    },
    nextFollowUpDate: daysAhead(3),
    publicToken: crypto.randomBytes(32).toString("hex"),
    publicEnabled: true,
  });
  await Payment.create({
    ownerId: staff1._id,
    orderId: ord5._id,
    type: "ADVANCE",
    amount: 150000,
    mode: "BANK",
    referenceNo: "NEFT/SBIN0029384",
    receivedDate: daysAgo(12),
  });

  // Order 6: MANUFACTURING Stage - Ready to Ship (Staff 2, 100% progress)
  const qno6 = await getNextQuotationNo();
  const totals6 = calculateOrderTotals(
    [{ description: "Adjustable Telescopic Prop 3.0m - 4.5m", size: "3.0-4.5 m", qty: 200, unit: "NOS", rate: 1100 }],
    0,
    18,
    2500
  );
  const ord6 = await Order.create({
    ownerId: staff2._id,
    customerId: customers[3]._id,
    quotationNo: qno6,
    quotationDate: daysAgo(18),
    validTill: daysAgo(3),
    items: totals6.items,
    subtotal: totals6.subtotal,
    discountPercent: totals6.discountPercent,
    discountAmount: totals6.discountAmount,
    gstPercent: totals6.gstPercent,
    gstAmount: totals6.gstAmount,
    freight: totals6.freight,
    roundOff: totals6.roundOff,
    grandTotal: totals6.grandTotal,
    stage: "MANUFACTURING",
    status: "OPEN",
    stageDates: { quotation: daysAgo(18), advance: daysAgo(14), manufacturing: daysAgo(10) },
    manufacturing: {
      progressPercent: 100, // Ready to Ship!
      startDate: daysAgo(10),
      readyDate: now,
      remarks: "All 200 props painted and bundled. Ready for dispatch.",
    },
    nextFollowUpDate: now,
    publicToken: crypto.randomBytes(32).toString("hex"),
    publicEnabled: true,
  });
  await Payment.create({
    ownerId: staff2._id,
    orderId: ord6._id,
    type: "ADVANCE",
    amount: 130000,
    mode: "BANK",
    referenceNo: "RTGS/PUNB8847291",
    receivedDate: daysAgo(14),
  });

  // Order 7: SHIPPING Stage (Staff 1, in transit with Bilty)
  const qno7 = await getNextQuotationNo();
  const totals7 = calculateOrderTotals(
    [
      { description: "Shuttering Plate 900x600 mm", size: "900x600", qty: 150, unit: "NOS", rate: 450 },
      { description: "Base Plate 150x150 mm", size: "150x150", qty: 150, unit: "NOS", rate: 120 },
    ],
    0,
    18,
    1800
  );
  const ord7 = await Order.create({
    ownerId: staff1._id,
    customerId: customers[0]._id,
    quotationNo: qno7,
    quotationDate: daysAgo(20),
    validTill: daysAgo(5),
    items: totals7.items,
    subtotal: totals7.subtotal,
    discountPercent: totals7.discountPercent,
    discountAmount: totals7.discountAmount,
    gstPercent: totals7.gstPercent,
    gstAmount: totals7.gstAmount,
    freight: totals7.freight,
    roundOff: totals7.roundOff,
    grandTotal: totals7.grandTotal,
    stage: "SHIPPING",
    status: "OPEN",
    stageDates: {
      quotation: daysAgo(20),
      advance: daysAgo(17),
      manufacturing: daysAgo(12),
      shipping: daysAgo(1),
    },
    manufacturing: { progressPercent: 100 },
    shipping: {
      transporter: "VRL Logistics Ltd",
      lrNumber: "VRL-CHD-99281",
      vehicleNo: "PB 65 AB 4589",
      dispatchDate: daysAgo(1),
      eta: daysAhead(1),
      freightPaidBy: "TO_PAY_CUSTOMER",
    },
    nextFollowUpDate: daysAhead(1),
    publicToken: crypto.randomBytes(32).toString("hex"),
    publicEnabled: true,
  });
  await Shipment.create({
    ownerId: staff1._id,
    orderId: ord7._id,
    shipmentNo: "CH/2526/0001",
    challanNo: "CH/2526/0001",
    items: ord7.items.map((it: { _id?: unknown; description: string; size?: string; unit?: string; qty: number }) => ({
      orderItemId: it._id ? String(it._id) : "item-1",
      description: it.description,
      size: it.size || "",
      unit: it.unit || "NOS",
      qty: it.qty,
    })),
    transporter: "VRL Logistics Ltd",
    lrNumber: "VRL-CHD-99281",
    vehicleNo: "PB 65 AB 4589",
    driverName: "Kewal Singh",
    driverPhone: "9814099881",
    dispatchDate: daysAgo(1),
    eta: daysAhead(1),
    freightAmount: 1800,
    status: "IN_TRANSIT",
  });
  await Payment.create({
    ownerId: staff1._id,
    orderId: ord7._id,
    type: "ADVANCE",
    amount: 50000,
    mode: "BANK",
    referenceNo: "ICIC99482910",
    receivedDate: daysAgo(17),
  });

  // Order 8: DELIVERED Stage (Staff 2, fully paid and delivered)
  const qno8 = await getNextQuotationNo();
  const totals8 = calculateOrderTotals(
    [{ description: "U-Head Jack 450 mm", size: "450 mm", qty: 100, unit: "NOS", rate: 260 }],
    0,
    18,
    1000
  );
  const ord8 = await Order.create({
    ownerId: staff2._id,
    customerId: customers[4]._id,
    quotationNo: qno8,
    quotationDate: daysAgo(25),
    validTill: daysAgo(10),
    items: totals8.items,
    subtotal: totals8.subtotal,
    discountPercent: totals8.discountPercent,
    discountAmount: totals8.discountAmount,
    gstPercent: totals8.gstPercent,
    gstAmount: totals8.gstAmount,
    freight: totals8.freight,
    roundOff: totals8.roundOff,
    grandTotal: totals8.grandTotal,
    stage: "DELIVERED",
    status: "OPEN",
    stageDates: {
      quotation: daysAgo(25),
      advance: daysAgo(22),
      manufacturing: daysAgo(18),
      shipping: daysAgo(8),
      delivered: daysAgo(4),
    },
    manufacturing: { progressPercent: 100 },
    shipping: {
      transporter: "Local Tata 407",
      lrNumber: "LOCAL-407-11",
      vehicleNo: "CH 01 T 8829",
      dispatchDate: daysAgo(8),
    },
    delivery: {
      deliveredDate: daysAgo(4),
      receivedBy: "Manoj Kumar (Store In-charge)",
      remarks: "Delivered in intact condition. Signed challan received.",
    },
    publicToken: crypto.randomBytes(32).toString("hex"),
    publicEnabled: true,
  });
  await Shipment.create({
    ownerId: staff2._id,
    orderId: ord8._id,
    shipmentNo: "CH/2526/0002",
    challanNo: "CH/2526/0002",
    items: ord8.items.map((it: { _id?: unknown; description: string; size?: string; unit?: string; qty: number }) => ({
      orderItemId: it._id ? String(it._id) : "item-1",
      description: it.description,
      size: it.size || "",
      unit: it.unit || "NOS",
      qty: it.qty,
    })),
    transporter: "Local Tata 407",
    lrNumber: "LOCAL-407-11",
    vehicleNo: "CH 01 T 8829",
    driverName: "Harbans Lal",
    driverPhone: "9872011223",
    dispatchDate: daysAgo(8),
    deliveredDate: daysAgo(4),
    receivedBy: "Manoj Kumar (Store In-charge)",
    freightAmount: 1000,
    status: "DELIVERED",
  });
  await Payment.create({
    ownerId: staff2._id,
    orderId: ord8._id,
    type: "ADVANCE",
    amount: 15000,
    mode: "UPI",
    referenceNo: "UPI/9988221100",
    receivedDate: daysAgo(22),
  });
  await Payment.create({
    ownerId: staff2._id,
    orderId: ord8._id,
    type: "BALANCE",
    amount: ord8.grandTotal - 15000,
    mode: "BANK",
    referenceNo: "HDFC88471920",
    receivedDate: daysAgo(4),
    note: "Final balance settled on delivery.",
  });

  console.log("✅ 8 Demo Orders created at stages: Quotation, Advance, Manufacturing (60% and 100%), Shipping, Delivered.");
  console.log("🎉 Seed demo successfully completed!");

  await mongoose.disconnect();
}

seedDemo().catch((err) => {
  console.error("Demo seed failed:", err);
  process.exit(1);
});

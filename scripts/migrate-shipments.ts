import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import dns from "dns";
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch {}

import mongoose from "mongoose";
import { Order } from "../src/models/Order";
import { Shipment } from "../src/models/Shipment";
import { getNextChallanNo } from "../src/lib/counters";
import { deriveItemStatus } from "../src/lib/stages";

async function migrateLegacyShipments() {
  const applyMode = process.argv.includes("--apply");
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    console.error("❌ MONGODB_URI is missing in environment variables.");
    process.exit(1);
  }

  console.log("=======================================================");
  console.log(
    applyMode
      ? "⚠️  RUNNING MIGRATION IN --apply MODE (WRITING TO DATABASE)"
      : "🔍 RUNNING MIGRATION IN --dry-run MODE (NO CHANGES WRITTEN)"
  );
  console.log("=======================================================");

  if (!applyMode) {
    console.log("Tip: Pass --apply once you have verified the dry-run preview below.\n");
  }

  await mongoose.connect(uri);

  // Find all orders that carry legacy single-shipping data
  const legacyOrders = await Order.find({
    $or: [
      { "shipping.transporter": { $exists: true, $nin: ["", null] } },
      { "shipping.lrNumber": { $exists: true, $nin: ["", null] } },
    ],
  }).sort({ quotationDate: 1 });

  let candidateCount = 0;
  let migratedCount = 0;
  let skippedWithExisting = 0;

  for (const order of legacyOrders) {
    const existingCount = await Shipment.countDocuments({ orderId: order._id });
    if (existingCount > 0) {
      skippedWithExisting++;
      continue;
    }

    candidateCount++;
    const transporter = order.shipping?.transporter?.trim() || "Legacy Transporter";
    const lrNumber = order.shipping?.lrNumber?.trim() || `LEGACY-${order.quotationNo}`;
    const dispatchDate = order.shipping?.dispatchDate || order.stageDates?.shipping || order.updatedAt;
    const targetStatus = order.stage === "DELIVERED" ? "DELIVERED" : "DISPATCHED";

    const shipmentItems = order.items.map((it) => {
      const qtyToMigrate =
        it.dispatchedQty && it.dispatchedQty > 0 ? it.dispatchedQty : it.qty;
      return {
        orderItemId: it._id ? it._id.toString() : "",
        description: it.description,
        size: it.size,
        unit: it.unit || "NOS",
        qty: qtyToMigrate,
      };
    });

    console.log(
      `[Candidate] Order ${order.quotationNo} (${order.stage}) -> Shipment #1: ${transporter}, LR: ${lrNumber}, Status: ${targetStatus}, Items: ${shipmentItems.length}`
    );

    if (!applyMode) {
      continue;
    }

    const challanNo = await getNextChallanNo("CH");
    await Shipment.create({
      ownerId: order.ownerId,
      orderId: order._id,
      shipmentNo: challanNo,
      challanNo,
      invoiceNo: order.invoiceNo,
      items: shipmentItems,
      transporter,
      lrNumber,
      vehicleNo: order.shipping?.vehicleNo,
      dispatchDate,
      eta: order.shipping?.eta,
      status: targetStatus,
      deliveredDate: targetStatus === "DELIVERED" ? order.delivery?.deliveredDate || dispatchDate : undefined,
      receivedBy: targetStatus === "DELIVERED" ? order.delivery?.receivedBy : undefined,
      notes: "Migrated from legacy single-shipping order data",
    });

    // Ensure order items reflect dispatchedQty cleanly
    let modifiedItems = false;
    for (const item of order.items) {
      if ((item.dispatchedQty || 0) === 0 && (order.stage === "SHIPPING" || order.stage === "DELIVERED")) {
        item.dispatchedQty = item.qty;
        item.producedQty = Math.max(item.producedQty || 0, item.qty);
        item.readyQty = 0;
        item.itemStatus = deriveItemStatus(item.qty, item.producedQty, item.dispatchedQty);
        modifiedItems = true;
      }
    }

    if (modifiedItems) {
      order.version = (order.version || 1) + 1;
      await order.save();
    }

    migratedCount++;
    console.log(`  ✅ Created Shipment ${challanNo} for ${order.quotationNo}`);
  }

  console.log("\n=======================================================");
  console.log(`Scanned legacy-shipping orders: ${legacyOrders.length}`);
  console.log(`Already had Shipment records (skipped): ${skippedWithExisting}`);
  console.log(`Eligible candidates: ${candidateCount}`);
  if (applyMode) {
    console.log(`Migrated into Shipment #1: ${migratedCount}`);
  } else {
    console.log("Dry-run complete. No records were modified.");
  }
  console.log("=======================================================");

  await mongoose.disconnect();
}

migrateLegacyShipments().catch((err) => {
  console.error("❌ Migration error:", err);
  process.exit(1);
});

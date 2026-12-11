import type mongoose from "mongoose";

export interface ItemInput {
  productId?: string | mongoose.Types.ObjectId;
  description: string;
  size?: string;
  hsn?: string;
  qty: number;
  unit?: string;
  rate: number;
}

export interface CalculatedItem extends ItemInput {
  unit: string;
  amount: number;
}

export interface OrderTotals {
  items: CalculatedItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  gstPercent: number;
  gstAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  freight: number;
  roundOff: number;
  grandTotal: number;
}

function roundToTwo(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Server-side authoritative totals calculation with GST split.
 * Never trusts numbers submitted by client.
 */
export function calculateOrderTotals(
  rawItems: ItemInput[],
  discountPercent = 0,
  gstPercent = 18,
  freight = 0,
  companyState?: string,
  customerState?: string,
  freightGstMode: "INCLUDED" | "EXCLUDED" = "EXCLUDED"
): OrderTotals {
  const safeDiscountPercent = Math.min(100, Math.max(0, Number(discountPercent) || 0));
  const safeGstPercent = Math.min(28, Math.max(0, Number(gstPercent) || 0));
  const safeFreight = Math.max(0, Number(freight) || 0);

  const items: CalculatedItem[] = rawItems.map((item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const rate = Math.max(0, Number(item.rate) || 0);
    const amount = roundToTwo(qty * rate);

    return {
      productId: item.productId,
      description: item.description.trim(),
      size: item.size?.trim() || "",
      hsn: item.hsn?.trim() || "7308",
      qty,
      unit: item.unit?.trim().toUpperCase() || "NOS",
      rate,
      amount,
    };
  });

  const subtotal = roundToTwo(items.reduce((sum, it) => sum + it.amount, 0));
  const discountAmount = roundToTwo(subtotal * (safeDiscountPercent / 100));
  const taxableGoods = roundToTwo(Math.max(0, subtotal - discountAmount));

  // If freight is INCLUDED in GST calculation, freight is taxed
  const taxableBase = freightGstMode === "INCLUDED" ? taxableGoods + safeFreight : taxableGoods;
  const gstAmount = roundToTwo(taxableBase * (safeGstPercent / 100));

  // State-based split
  const isSameState =
    Boolean(companyState && customerState) &&
    companyState?.trim().toLowerCase() === customerState?.trim().toLowerCase();

  const halfGst = roundToTwo(gstAmount / 2);
  const cgst = isSameState ? halfGst : 0;
  const sgst = isSameState ? roundToTwo(gstAmount - halfGst) : 0;
  const igst = isSameState ? 0 : gstAmount;

  const grandTotalRaw = taxableGoods + gstAmount + safeFreight;
  const grandTotal = Math.round(grandTotalRaw);
  const roundOff = roundToTwo(grandTotal - grandTotalRaw);

  return {
    items,
    subtotal,
    discountPercent: safeDiscountPercent,
    discountAmount,
    taxableAmount: taxableGoods,
    gstPercent: safeGstPercent,
    gstAmount,
    cgst,
    sgst,
    igst,
    freight: safeFreight,
    roundOff,
    grandTotal,
  };
}

/**
 * Derived payment status based on grandTotal and totalPaid
 */
export function getPaymentStatus(grandTotal: number, totalPaid: number): "PENDING" | "PARTIAL" | "PAID" {
  const roundedPaid = Math.round(totalPaid * 100) / 100;
  const roundedTotal = Math.round(grandTotal * 100) / 100;

  if (roundedPaid <= 0) return "PENDING";
  if (roundedPaid >= roundedTotal) return "PAID";
  return "PARTIAL";
}

/**
 * Indian digit grouping currency formatter (e.g. ₹1,25,000.00)
 */
export function formatINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return "₹0.00";
  }

  const rounded = Number(amount).toFixed(2);
  const [integerPart, decimalPart] = rounded.split(".");

  // Indian numbering regex: last 3 digits, then groups of 2 digits
  const lastThree = integerPart.slice(-3);
  const otherNumbers = integerPart.slice(0, -3);
  const formattedInteger =
    otherNumbers !== ""
      ? otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + lastThree
      : lastThree;

  return `₹${formattedInteger}.${decimalPart}`;
}

/**
 * Date formatter in Asia/Kolkata timezone (DD/MM/YYYY)
 */
export function formatDateIST(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return "—";
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

/**
 * Returns UTC Date boundaries corresponding to 00:00:00.000 and 23:59:59.999 in Asia/Kolkata (IST).
 */
export function getIstDayBounds(now = new Date()): { start: Date; end: Date } {
  const istString = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
  const istNow = new Date(istString);
  const utcMidnightIst = Date.UTC(
    istNow.getFullYear(),
    istNow.getMonth(),
    istNow.getDate(),
    0,
    0,
    0,
    0
  );
  const start = new Date(utcMidnightIst - 5.5 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
  return { start, end };
}

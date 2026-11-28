import { Counter } from "@/models/Counter";
import { connectDB } from "@/lib/db";

/**
 * Calculates current Financial Year in IST (April - March)
 * e.g.
 * April 2026 to March 2027 => "2627"
 * January 2026 to March 2026 => "2526"
 */
export function getFinancialYearIST(date = new Date()): string {
  const istDateString = date.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
  const istDate = new Date(istDateString);

  const year = istDate.getFullYear();
  const month = istDate.getMonth() + 1; // 1-12

  let startYear = year;
  let endYear = year + 1;

  if (month < 4) {
    // January to March belongs to previous FY
    startYear = year - 1;
    endYear = year;
  }

  const startShort = startYear.toString().slice(-2);
  const endShort = endYear.toString().slice(-2);

  return `${startShort}${endShort}`;
}

/**
 * Generates an atomic sequential number: <PREFIX>/<FY>/<4-digit seq>
 * e.g. QT/2627/0001, INV/2627/0001, CH/2627/0001
 * Guarantees no two staff can ever get the same sequence number under concurrency.
 * Retries once if a collision occurs.
 */
export async function getNextAtomicNumber(type: "quotation" | "invoice" | "challan", prefix?: string): Promise<string> {
  await connectDB();
  const fy = getFinancialYearIST();
  const counterKey = `${type}_${fy}`;
  const defaultPrefix = type === "quotation" ? "QT" : type === "invoice" ? "INV" : "CH";
  const finalPrefix = (prefix || defaultPrefix).trim().toUpperCase();

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const doc = await Counter.findOneAndUpdate(
        { key: counterKey },
        { $inc: { seq: 1 } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      const seq = doc.seq;
      const formattedSeq = seq.toString().padStart(4, "0");
      return `${finalPrefix}/${fy}/${formattedSeq}`;
    } catch (error: unknown) {
      if (attempt === 0 && error && typeof error === "object" && "code" in error && (error as { code: number }).code === 11000) {
        // Retry once on race condition
        continue;
      }
      throw error;
    }
  }

  throw new Error(`${type} number generation failed after retry`);
}

export async function getNextQuotationNo(prefix?: string): Promise<string> {
  return getNextAtomicNumber("quotation", prefix);
}

export async function getNextInvoiceNo(prefix?: string): Promise<string> {
  return getNextAtomicNumber("invoice", prefix);
}

export async function getNextChallanNo(prefix?: string): Promise<string> {
  return getNextAtomicNumber("challan", prefix);
}

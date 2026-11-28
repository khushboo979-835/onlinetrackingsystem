import { z } from "zod";

export const paymentSchema = z.object({
  type: z.enum(["ADVANCE", "BALANCE", "OTHER"]).default("ADVANCE"),
  amount: z.coerce.number().positive("Amount 0 se bada hona chahiye"),
  mode: z.enum(["CASH", "UPI", "BANK", "CHEQUE"]).default("UPI"),
  referenceNo: z.string().trim().optional(),
  receivedDate: z.string().optional(),
  note: z.string().trim().optional(),
});

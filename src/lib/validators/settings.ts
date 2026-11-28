import { z } from "zod";

export const updateSettingsSchema = z.object({
  companyName: z.string().min(2, "Company name is required").trim(),
  address: z.string().min(2, "Address is required").trim(),
  city: z.string().min(2, "City is required").trim(),
  state: z.string().min(2, "State is required").trim(),
  pincode: z.string().regex(/^\d{6}$/, "Pincode must be 6 digits").or(z.string().length(0)),
  gstin: z
    .string()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, "Invalid Indian GSTIN format")
    .or(z.string().length(0)),
  phone: z.string().min(10, "Phone number must be at least 10 digits").trim(),
  email: z.string().email("Valid email is required").or(z.string().length(0)),
  logoUrl: z.string().url().or(z.string().length(0)).optional(),
  bankName: z.string().trim().optional(),
  accountNo: z.string().trim().optional(),
  ifsc: z.string().trim().optional(),
  branch: z.string().trim().optional(),
  upiId: z.string().trim().optional(),
  quotationTerms: z.string().trim().optional(),
  invoiceTerms: z.string().trim().optional(),
  defaultGstPercent: z.number().min(0).max(100).default(18),
  advanceRequiredPercent: z.number().min(0).max(100).default(50),
  freightGstMode: z.enum(["INCLUDED", "EXCLUDED"]).default("EXCLUDED"),
  scanDailyLimitPerUser: z.number().min(1).max(500).default(30),
  invoicePrefix: z.string().min(1).max(10).trim().default("INV"),
  quotationPrefix: z.string().min(1).max(10).trim().default("QT"),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

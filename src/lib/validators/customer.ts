import { z } from "zod";

export function normalizePhone(rawPhone: string): string {
  // Strip non-digits
  const digits = rawPhone.replace(/\D/g, "");
  // If starts with 91 and has 12 digits, extract last 10 digits
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  // If starts with 0 and has 11 digits, extract last 10 digits
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits;
}

export const customerSchema = z.object({
  name: z.string().min(2, "Party ka naam kam se kam 2 akshar ka hona chahiye").trim(),
  contactPerson: z.string().trim().optional(),
  phone: z
    .string()
    .min(10, "Phone number kam se kam 10 digits ka hona chahiye")
    .transform((val) => normalizePhone(val))
    .refine((val) => val.length === 10, {
      message: "Kripya 10-digit ka valid mobile number dalein",
    }),
  whatsapp: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val ? normalizePhone(val) : undefined)),
  email: z.string().email("Valid email dalein").optional().or(z.literal("")),
  address: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  pincode: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || /^[1-9][0-9]{5}$/.test(val), {
      message: "Pincode 6-digit ka hona chahiye",
    }),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .refine((val) => !val || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(val), {
      message: "Valid GSTIN format dalein (e.g. 04AAAAA0000A1Z5)",
    }),
  notes: z.string().trim().optional(),
  ownerId: z.string().optional(), // Allowed for admin only
});

export const updateCustomerSchema = customerSchema.partial();

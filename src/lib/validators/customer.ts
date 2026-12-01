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
  name: z.string().min(2, "Party name must be at least 2 characters").trim(),
  contactPerson: z.string().trim().optional(),
  phone: z
    .string()
    .min(10, "Phone number must be at least 10 digits")
    .transform((val) => normalizePhone(val))
    .refine((val) => val.length === 10, {
      message: "Please enter a valid 10-digit mobile number",
    }),
  whatsapp: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val ? normalizePhone(val) : undefined)),
  email: z.string().email("Please enter a valid email address").optional().or(z.literal("")),
  address: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  pincode: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || /^[1-9][0-9]{5}$/.test(val), {
      message: "Pincode must be 6 digits",
    }),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .refine((val) => !val || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(val), {
      message: "Please enter a valid GSTIN format (e.g. 04AAAAA0000A1Z5)",
    }),
  notes: z.string().trim().optional(),
  ownerId: z.string().optional(), // Allowed for admin only
});

export const updateCustomerSchema = customerSchema.partial();

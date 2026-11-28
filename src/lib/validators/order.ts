import { z } from "zod";

export const orderItemSchema = z.object({
  productId: z.string().optional(),
  description: z.string().min(1, "Item description zaroori hai").trim(),
  size: z.string().trim().optional(),
  hsn: z.string().trim().default("7308"),
  qty: z.coerce.number().positive("Quantity 0 se badi honi chahiye"),
  unit: z.string().trim().default("NOS"),
  rate: z.coerce.number().min(0, "Rate 0 ya usse bada hona chahiye"),
});

export const createOrderSchema = z.object({
  customerId: z.string().min(1, "Customer select karna zaroori hai"),
  quotationDate: z.string().optional(),
  validTill: z.string().optional(),
  items: z.array(orderItemSchema).min(1, "Kam se kam ek item add karein"),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  gstPercent: z.coerce.number().min(0).max(28).default(18),
  freight: z.coerce.number().min(0).default(0),
  terms: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  ownerId: z.string().optional(), // For admin creating on behalf of staff
  advanceRequiredPercent: z.coerce.number().min(0).max(100).default(50),
});

export const updateOrderSchema = createOrderSchema.partial().extend({
  manufacturing: z
    .object({
      progressPercent: z.coerce.number().min(0).max(100).optional(),
      startDate: z.string().optional(),
      readyDate: z.string().optional(),
      remarks: z.string().optional(),
    })
    .optional(),
  shipping: z
    .object({
      transporter: z.string().optional(),
      lrNumber: z.string().optional(),
      vehicleNo: z.string().optional(),
      dispatchDate: z.string().optional(),
      eta: z.string().optional(),
      freightPaidBy: z.enum(["PAID_BY_COMPANY", "TO_PAY_CUSTOMER"]).optional(),
    })
    .optional(),
  delivery: z
    .object({
      deliveredDate: z.string().optional(),
      receivedBy: z.string().optional(),
      remarks: z.string().optional(),
    })
    .optional(),
});

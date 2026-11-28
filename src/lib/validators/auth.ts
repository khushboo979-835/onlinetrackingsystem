import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Kripya valid email dalein"),
  password: z.string().min(8, "Password kam se kam 8 akshar ka hona chahiye"),
});

export const createUserSchema = z.object({
  name: z.string().min(2, "Naam kam se kam 2 akshar ka hona chahiye"),
  email: z.string().email("Valid email dalein"),
  password: z.string().min(8, "Temporary password kam se kam 8 akshar ka hona chahiye"),
  role: z.enum(["admin", "staff"]).default("staff"),
});

export const updateUserSchema = z.object({
  isActive: z.boolean().optional(),
  password: z.string().min(8, "Password kam se kam 8 akshar ka hona chahiye").optional(),
});

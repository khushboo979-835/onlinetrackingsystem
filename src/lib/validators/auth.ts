import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().min(2, "Please enter your email or username").trim(),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export const createUserSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").trim(),
  email: z.string().email("Please enter a valid email address"),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,30}$/, "Username must be 3-30 characters (letters, numbers, ., _, -)")
    .optional()
    .or(z.literal("")),
  password: z.string().min(8, "Temporary password must be at least 8 characters"),
  role: z.enum(["admin", "staff"]).default("staff"),
});

export const updateUserSchema = z.object({
  isActive: z.boolean().optional(),
  password: z.string().min(8, "Password must be at least 8 characters").optional(),
});

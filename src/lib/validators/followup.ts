import { z } from "zod";

export const followUpSchema = z.object({
  mode: z.enum(["CALL", "WHATSAPP", "VISIT", "EMAIL"]).default("CALL"),
  note: z.string().min(2, "Follow-up note likhna zaroori hai").trim(),
  outcome: z.string().trim().optional(),
  nextDate: z.string().optional(),
});

export const snoozeSchema = z.object({
  days: z.enum(["1", "3", "7", "custom"]),
  customDate: z.string().optional(),
});


import { z } from "zod";

// CREATE SERVICE SCHEMA
export const createServiceSchema = z.object({
  name: z.string().trim().min(1).max(100),

  url: z
    .string()
    .trim()
    .pipe(z.url())
    .refine(
      (value) =>
        value.startsWith("http://") ||
        value.startsWith("https://"),
      "URL must use HTTP or HTTPS",
    ),

  intervalSeconds: z.number().int().min(30).max(86400),
});

export type CreateServiceInput = z.infer<
  typeof createServiceSchema
>;

// EDIT SERVICE SCHEMA
// Editing requires all three fields together.
export const updateServiceSchema = createServiceSchema;

export type UpdateServiceInput = z.infer<
  typeof updateServiceSchema
>;

// UPDATE MONITORING INTERVAL
export const updateServiceIntervalSchema = z.object({
  intervalSeconds: z.number().int().min(30).max(86400),
});

export type UpdateServiceIntervalInput = z.infer<
  typeof updateServiceIntervalSchema
>;

// UPDATE SERVICE STATUS
export const updateServiceStatusSchema = z.object({
  isActive: z.boolean(),
});

export type UpdateServiceStatusInput = z.infer<
  typeof updateServiceStatusSchema
>;

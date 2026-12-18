import { z } from "zod";

export const createSimulationSchema = z.object({
  serviceId: z.uuid(),
  scenarioType: z.enum([
    "HTTP_500",
    "SLOW_RESPONSE",
    "UNAVAILABLE",
    "INTERMITTENT",
  ]),
});

export type CreateSimulationInput = z.infer<
  typeof createSimulationSchema
>;
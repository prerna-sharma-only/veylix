// 1. Fetch active services from PostgreSQL.
// 2. Register one recurring BullMQ scheduler per service.
// 3. Use the service ID as a stable scheduler identifier.
// 4. Pass the service ID and URL to the worker.


import { healthCheckQueue } from "../queues/health-check.queue.js";
import { getActiveServices } from "../services/health-check.repository.js";
import type { ActiveService } from "../services/health-check.repository.js";

export const initializeHealthCheckSchedulers = async (): Promise<void> => {
    const services = await getActiveServices();

    console.log(`Initializing schedulers for ${services.length} active services`);

    for (const service of services) {
        await syncServiceScheduler(service);

        console.log(`Scheduler registered for: ${service.id}`);
    }
};

// getActiveServices()	Retrieves active services from PostgreSQL
// for...of	Processes each service
// health-check:${service.id}	Unique, stable scheduler ID
// every	Recurrence interval in milliseconds
// name	Job name consumed by the worker
// data	Payload passed to the worker

export const syncServiceScheduler = async (
    service: ActiveService
): Promise<void> => {
    await healthCheckQueue.upsertJobScheduler(
        `health-check:${service.id}`,
        {
            every: service.interval_seconds * 1000,
        },
        {
            name: "health-check",
            data: {
                serviceId: service.id,
                url: service.url,
            },
        }
    );
};

export const removeServiceScheduler = async (
  serviceId: string
): Promise<void> => {
  await healthCheckQueue.removeJobScheduler(
    `health-check:${serviceId}`
  );
};
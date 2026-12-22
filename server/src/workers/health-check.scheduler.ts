
import { healthCheckQueue } from "../queues/health-check.queue.js";
import {
  getAllServicesForScheduling,
} from "../services/health-check.repository.js";
import type { ActiveService } from "../services/health-check.repository.js";

const schedulerId = (serviceId: string): string =>
  `health-check:${serviceId}`;

export const syncServiceScheduler = async (
  service: ActiveService,
): Promise<void> => {
  await healthCheckQueue.upsertJobScheduler(
    schedulerId(service.id),
    {
      every: service.interval_seconds * 1000,
    },
    {
      name: "health-check",
      data: {
        serviceId: service.id,
        url: service.url,
      },
    },
  );
};

export const removeServiceScheduler = async (
  serviceId: string,
): Promise<void> => {
  await healthCheckQueue.removeJobScheduler(schedulerId(serviceId));
};

/**
 * PostgreSQL is the source of truth.
 * Reconcile all known service schedules against database state.
 */
export const reconcileHealthCheckSchedulers = async (): Promise<void> => {
  const services = await getAllServicesForScheduling();

  const activeIds = new Set(
    services.filter((service) => service.is_active).map((service) => service.id),
  );

  for (const service of services) {
    if (service.is_active) {
      await syncServiceScheduler(service);
    }
  }

  // Remove stale schedules for inactive or deleted services.
  const schedulers = await healthCheckQueue.getJobSchedulers(0, -1, true);

  for (const scheduler of schedulers) {
    if (!scheduler.key.startsWith("health-check:")) {
      continue;
    }

    const serviceId = scheduler.key.slice("health-check:".length);

    if (!activeIds.has(serviceId)) {
      await healthCheckQueue.removeJobScheduler(scheduler.key);
    }
  }

  console.info(
    `Scheduler reconciliation completed: ${activeIds.size} active services.`,
  );
};

export const initializeHealthCheckSchedulers = async (): Promise<void> => {
  await reconcileHealthCheckSchedulers();
};

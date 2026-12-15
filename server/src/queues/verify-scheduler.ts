import { healthCheckQueue } from "./health-check.queue.js";

const verifySchedulers = async (): Promise<void> => {
  try {
    const schedulers = await healthCheckQueue.getJobSchedulers();

    console.log("Registered BullMQ schedulers:");

    for (const scheduler of schedulers) {
      console.log({
        id: scheduler.key,
        name: scheduler.name,
        every: scheduler.every,
      });
    }
  } catch (error) {
    console.error("Scheduler verification failed:", error);
  } finally {
    await healthCheckQueue.close();
  }
};

verifySchedulers();
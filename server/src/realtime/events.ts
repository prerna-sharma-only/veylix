
export type HealthCheckCreatedEvent = {
  serviceId: string;
  status: "UP" | "DOWN" | "DEGRADED";
  httpStatusCode: number | null;
  responseTimeMs: number;
  checkedAt: string;
};

export type IncidentUpdatedEvent = {
  serviceId: string;
  incidentId: string;
  status: "OPEN" | "RECOVERING" | "RESOLVED";
  action: "CREATE" | "START_RECOVERY" | "REOPEN" | "RESOLVE";
  updatedAt: string;
};

export type SimulationCompletedEvent = {
  simulationId: string;
  serviceId: string;
  scenarioType: string;
  status: "COMPLETED" | "FAILED";
  completedAt: string;
};

export type VeylixServerToClientEvents = {
  "health_check:created": (event: HealthCheckCreatedEvent) => void;
  "incident:updated": (event: IncidentUpdatedEvent) => void;
  "simulation:completed": (event: SimulationCompletedEvent) => void;
};

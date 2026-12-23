
import { io, type Socket } from "socket.io-client";

const API_BASE_URL = import.meta.env.VITE_API_URL as string;

const SOCKET_URL = API_BASE_URL.replace(/\/api\/?$/, "");

export type VeylixServerEvents = {
  "health_check:created": (payload: {
    serviceId: string;
    status: "UP" | "DOWN" | "DEGRADED";
    httpStatusCode: number | null;
    responseTimeMs: number;
    checkedAt: string;
  }) => void;

  "incident:updated": (payload: {
    serviceId: string;
    incidentId: string;
    status: "OPEN" | "RECOVERING" | "RESOLVED";
    action: "CREATE" | "START_RECOVERY" | "REOPEN" | "RESOLVE";
    updatedAt: string;
  }) => void;

  "simulation:completed": (payload: {
    simulationId: string;
    serviceId: string;
    scenarioType: string;
    status: "COMPLETED" | "FAILED";
    completedAt: string;
  }) => void;
};

export type VeylixClientEvents = Record<string, (...args: never[]) => void>;

export type VeylixSocket = Socket<
  VeylixServerEvents,
  VeylixClientEvents
>;

export function createVeylixSocket(token: string): VeylixSocket {
  return io(SOCKET_URL, {
    auth: { token },
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
    timeout: 10000,
    transports: ["websocket"],
  });
}

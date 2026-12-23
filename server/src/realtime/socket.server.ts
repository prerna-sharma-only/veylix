
import type { Server as HttpServer } from "node:http";
import { Redis } from "ioredis";
import jwt from "jsonwebtoken";
import { Server as SocketIOServer } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import type {
    VeylixServerToClientEvents,
} from "./events.js";

import { env } from "../config/env.js";
import { JWT_SECRET } from "../config/jwt.js";

type VeylixSocketServer = SocketIOServer<
    {},
    VeylixServerToClientEvents
>;

const USER_ID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let io: VeylixSocketServer | undefined;
let pubClient: Redis | undefined;
let subClient: Redis | undefined;

export const getUserRoom = (userId: string): string => `user:${userId}`;

export const getSocketServer = (): VeylixSocketServer => {
    if (!io) {
        throw new Error("Socket.IO server has not been initialized.");
    }

    return io;
};

export const emitToUser = <K extends keyof VeylixServerToClientEvents>(
    userId: string,
    event: K,
    ...args: Parameters<VeylixServerToClientEvents[K]>
): boolean => {
    if (!io) {
        return false;
    }

    io.to(getUserRoom(userId)).emit(event, ...args);
    return true;
};

export const initializeSocketServer = async (
    httpServer: HttpServer,
): Promise<VeylixSocketServer> => {
    if (io) {
        throw new Error("Socket.IO server is already initialized.");
    }

    const publisher = new Redis({
        host: env.REDIS_HOST,
        port: env.REDIS_PORT,
        ...(env.REDIS_PASSWORD ? { password: env.REDIS_PASSWORD } : {}),
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
    });

    const subscriber = publisher.duplicate();

    try {
        await Promise.all([publisher.ping(), subscriber.ping()]);

        const socketServer =
            new SocketIOServer<{}, VeylixServerToClientEvents>(httpServer, {
                cors: {
                    origin: env.corsOrigins,
                    methods: ["GET", "POST"],
                },
                serveClient: false,
            });

        socketServer.adapter(createAdapter(publisher, subscriber));


        socketServer.use(async (socket, next) => {
            const token: unknown = socket.handshake.auth?.token;

            if (
                typeof token !== "string" ||
                token.length === 0 ||
                token.length > 4096
            ) {
                next(new Error("Unauthorized"));
                return;
            }

            try {
                const decoded = jwt.verify(token, JWT_SECRET, {
                    algorithms: ["HS256"],
                });

                if (
                    typeof decoded === "string" ||
                    typeof decoded.sub !== "string" ||
                    !USER_ID_PATTERN.test(decoded.sub)
                ) {
                    next(new Error("Unauthorized"));
                    return;
                }

                const userId = decoded.sub;

                socket.data.userId = userId;

                // Join the private room before accepting the connection.
                await socket.join(getUserRoom(userId));

                next();
            } catch (error) {
                if (error instanceof jwt.JsonWebTokenError) {
                    console.warn(`Socket authentication rejected: ${error.name}`);
                } else {
                    console.error("Socket authentication or room join failed:", error);
                }

                next(new Error("Unauthorized"));
            }
        });

        socketServer.on("connection", (socket) => {
            const userId = socket.data.userId as string;

            console.info(`Socket connected for user ${userId}`);

            socket.on("error", (error) => {
                console.error(`Socket error for user ${userId}:`, error);
            });
        });


        publisher.on("error", (error) => {
            console.error("Socket Redis publisher error:", error);
        });

        subscriber.on("error", (error) => {
            console.error("Socket Redis subscriber error:", error);
        });

        pubClient = publisher;
        subClient = subscriber;
        io = socketServer;

        console.info("Socket.IO server initialized with Redis adapter.");

        return socketServer;
    } catch (error) {
        await Promise.allSettled([
            publisher.quit(),
            subscriber.quit(),
        ]);

        throw error;
    }
};

export const closeSocketServer = async (): Promise<void> => {
    const socketServer = io;
    io = undefined;

    if (socketServer) {
        await new Promise<void>((resolve) => {
            socketServer.close(() => resolve());
        });
    }

    const clients = [pubClient, subClient].filter(
        (client): client is Redis => client !== undefined,
    );

    pubClient = undefined;
    subClient = undefined;

    await Promise.allSettled(
        clients.map(async (client) => {
            if (client.status === "end") return;
            await client.quit();
        }),
    );

    console.info("Socket.IO connections and Redis clients closed.");
};

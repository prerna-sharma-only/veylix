
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import jwt from "jsonwebtoken";
import { io as createClient, type Socket } from "socket.io-client";

import app from "../app.js";
import { pool } from "../config/db.js";
import { JWT_SECRET } from "../config/jwt.js";
import { closeRateLimitRedis } from "../middlewares/rate-limit.middleware.js";
import {
    closeSocketServer,
    emitToUser,
    initializeSocketServer,
} from "../realtime/socket.server.js";
import type { Socket as NetSocket } from "node:net";

const USER_A = "550e8400-e29b-41d4-a716-446655440000";
const USER_B = "650e8400-e29b-41d4-a716-446655440000";

let httpServer: Server;
let serverUrl: string;

const activeSockets = new Set<Socket>();
const activeHttpConnections = new Set<NetSocket>();

const createToken = (
    userId: string,
    expiresIn: jwt.SignOptions["expiresIn"] = "5m",
): string =>
    jwt.sign(
        { sub: userId },
        JWT_SECRET,
        {
            algorithm: "HS256",
            expiresIn,
        },
    );

/**
 * Closes a Socket.IO client and its underlying Engine.IO transport.
 */
const closeClientSocket = async (socket: Socket): Promise<void> => {
    activeSockets.delete(socket);

    const manager = socket.io;
    const engine = manager.engine;

    if (!engine || engine.readyState === "closed") {
        socket.disconnect();
        manager._close();
        return;
    }

    await new Promise<void>((resolve) => {
        let settled = false;
        let timeout: NodeJS.Timeout;

        const finish = () => {
            if (settled) return;

            settled = true;
            clearTimeout(timeout);
            resolve();
        };

        engine.once("close", finish);
        timeout = setTimeout(finish, 2000);

        socket.disconnect();
        manager._close();
    });

    socket.disconnect();
};

const connectSocket = (token: string): Promise<Socket> =>
    new Promise((resolve, reject) => {
        const socket = createClient(serverUrl, {
            auth: { token },
            reconnection: false,
            timeout: 5000,
            transports: ["websocket"],
        });

        activeSockets.add(socket);

        socket.once("connect", () => resolve(socket));

        socket.once("connect_error", (error) => {
            reject(error);
        });
    });

const expectConnectionRejected = async (token: string): Promise<void> => {
    const socket = createClient(serverUrl, {
        auth: { token },
        reconnection: false,
        timeout: 5000,
        transports: ["websocket"],
    });

    activeSockets.add(socket);

    try {
        const error = await new Promise<Error>((resolve, reject) => {
            socket.once("connect_error", resolve);

            socket.once("connect", () => {
                reject(
                    new Error("Unauthorized socket connection was accepted."),
                );
            });
        });

        assert.equal(error.message, "Unauthorized");
    } finally {
        await closeClientSocket(socket);
    }
};

before(async () => {
    httpServer = createServer(app);

    httpServer.on("connection", (socket) => {
        activeHttpConnections.add(socket);

        socket.on("close", () => {
            activeHttpConnections.delete(socket);
        });
    });

    await initializeSocketServer(httpServer);

    await new Promise<void>((resolve, reject) => {
        const onError = (error: Error) => reject(error);

        httpServer.once("error", onError);

        httpServer.listen(0, "127.0.0.1", () => {
            httpServer.off("error", onError);
            resolve();
        });
    });

    const address = httpServer.address();

    if (!address || typeof address === "string") {
        throw new Error("Could not determine test server address.");
    }

    serverUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
    console.log("[CLEANUP] Closing client sockets...");

    await Promise.all(
        [...activeSockets].map(closeClientSocket),
    );

    console.log("[CLEANUP] Closing Socket.IO server...");
    await closeSocketServer();

    console.log("[CLEANUP] Closing remaining TCP connections...");

    for (const connection of activeHttpConnections) {
        connection.destroy();
    }

    activeHttpConnections.clear();

    console.log("[CLEANUP] Closing HTTP server...");

    if (httpServer?.listening) {
        await new Promise<void>((resolve, reject) => {
            httpServer.close((error) => {
                if (error) reject(error);
                else resolve();
            });
        });
    }

    console.log("[CLEANUP] Closing rate-limit Redis...");
    await closeRateLimitRedis();

    console.log("[CLEANUP] Closing PostgreSQL...");
    await pool.end();

    console.log("[CLEANUP] All cleanup operations completed.");
});

test("rejects an invalid JWT", async () => {
    await expectConnectionRejected("invalid-token");
});

test("rejects an expired JWT", async () => {
    const expiredToken = createToken(USER_A, "-1s");

    await expectConnectionRejected(expiredToken);
});

test("accepts a valid JWT", async () => {
    const socket = await connectSocket(createToken(USER_A));

    try {
        assert.equal(socket.connected, true);
    } finally {
        await closeClientSocket(socket);
    }
});

test("delivers events only to the intended user's room", async () => {
    const socketA = await connectSocket(createToken(USER_A));
    const socketB = await connectSocket(createToken(USER_B));

    try {
        let userBReceivedEvent = false;

        socketB.on("health_check:created", () => {
            userBReceivedEvent = true;
        });

        const receivedByA = new Promise<unknown>((resolve) => {
            socketA.once("health_check:created", resolve);
        });

        const payload = {
            serviceId: "750e8400-e29b-41d4-a716-446655440000",
            status: "DOWN" as const,
            httpStatusCode: 500,
            responseTimeMs: 120,
            checkedAt: new Date().toISOString(),
        };

        const emitted = emitToUser(
            USER_A,
            "health_check:created",
            payload,
        );

        assert.equal(emitted, true);

        let timeout: NodeJS.Timeout | undefined;
        let receivedPayload: unknown;

        try {
            receivedPayload = await Promise.race([
                receivedByA,
                new Promise<never>((_, reject) => {
                    timeout = setTimeout(() => {
                        reject(new Error("User A did not receive the event."));
                    }, 3000);
                }),
            ]);
        } finally {
            if (timeout) {
                clearTimeout(timeout);
            }
        }

        assert.deepEqual(receivedPayload, payload);

        // Allow time for an incorrectly broadcast event to reach User B.
        await new Promise<void>((resolve) => {
            setTimeout(resolve, 250);
        });

        assert.equal(
            userBReceivedEvent,
            false,
            "User B must not receive User A's event.",
        );
    } finally {
        await Promise.all([
            closeClientSocket(socketA),
            closeClientSocket(socketB),
        ]);
    }
});

import jwt from "jsonwebtoken";
import { io } from "socket.io-client";

const testConnection = (auth, shouldConnect) =>
  new Promise((resolve, reject) => {
    const socket = io("http://localhost:3000", {
      auth,
      reconnection: false,
      timeout: 5000,
    });

    const cleanup = () => socket.disconnect();

    socket.once("connect", () => {
      cleanup();

      if (!shouldConnect) {
        reject(new Error("Invalid token was unexpectedly accepted."));
        return;
      }

      resolve("PASS: Valid JWT authenticated successfully.");
    });

    socket.once("connect_error", (error) => {
      cleanup();

      if (shouldConnect) {
        reject(error);
        return;
      }

      resolve(`PASS: Invalid token rejected: ${error.message}`);
    });
  });

try {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing.");
  }

  const token = jwt.sign(
    { sub: "550e8400-e29b-41d4-a716-446655440000" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "1m",
    },
  );

  console.log(
    await testConnection({ token: "invalid-token" }, false),
  );

  console.log(
    await testConnection({ token }, true),
  );
} catch (error) {
  console.error("Socket authentication test failed:", error);
  process.exitCode = 1;
}
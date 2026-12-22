
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../config/jwt.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const unauthorized = (res: Parameters<RequestHandler>[1]): void => {
  res.status(401).json({
    success: false,
    message: "Invalid or expired authentication token",
  });
};

export const authenticate: RequestHandler = (req, res, next) => {
  const authorization = req.headers.authorization;

  if (!authorization || authorization.length > 4200) {
    unauthorized(res);
    return;
  }

  const match = /^Bearer ([^\s]+)$/i.exec(authorization);

  if (!match) {
    unauthorized(res);
    return;
  }

  const token = match[1];

  if (token.length > 4096) {
    unauthorized(res);
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET, {
      algorithms: ["HS256"],
    });

    if (
      typeof decoded === "string" ||
      typeof decoded.sub !== "string" ||
      !UUID_REGEX.test(decoded.sub)
    ) {
      unauthorized(res);
      return;
    }

    res.locals.userId = decoded.sub;
    next();
  } catch {
    unauthorized(res);
  }
};

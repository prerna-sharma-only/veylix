type LogLevel = "info" | "warn" | "error";

type LogContext = Record<string, unknown>;

const writeLog = (
  level: LogLevel,
  event: string,
  context: LogContext = {},
): void => {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...context,
  };

  const output = JSON.stringify(entry);

  if (level === "error") {
    console.error(output);
  } else if (level === "warn") {
    console.warn(output);
  } else {
    console.info(output);
  }
};

export const logger = {
  info: (event: string, context?: LogContext) =>
    writeLog("info", event, context),

  warn: (event: string, context?: LogContext) =>
    writeLog("warn", event, context),

  error: (event: string, context?: LogContext) =>
    writeLog("error", event, context),
};
import pino from "pino";

const isDev = process.env.NODE_ENV !== "production";

const logger = pino(
  {
    level: isDev ? "debug" : "info",
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "body.password",
        "body.passwordHash",
        "*.accessToken",
        "*.refreshToken",
      ],
      censor: "[REDACTED]",
    },
    formatters: {
      level(label) {
        return { level: label };
      },
    },
    base: {
      pid: process.pid,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    // Most of the codebase logs winston-style: logger.info("msg", { ctx }).
    // pino expects (obj, msg) and silently dropped the context object, so
    // swap the arguments when the first one is a string.
    hooks: {
      logMethod(args, method) {
        if (args.length >= 2 && typeof args[0] === "string" && typeof args[1] === "object") {
          return method.apply(this, [args[1], args[0], ...args.slice(2)]);
        }
        return method.apply(this, args);
      },
    },
  },
  isDev
    ? pino.transport({
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "HH:MM:ss",
          ignore: "pid,hostname",
        },
      })
    : undefined
);

export default logger;

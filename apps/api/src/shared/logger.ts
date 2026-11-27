import { pino } from "pino";
import { env } from "../config/env.js";

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : "info",
  // Em dev, logs legíveis; em produção, JSON estruturado (pronto para Datadog/Loki etc.)
  ...(env.NODE_ENV === "development" && {
    transport: { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } },
  }),
  redact: ["req.headers.authorization", "password", "*.password"],
});

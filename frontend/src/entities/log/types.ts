import type { components } from "@/shared/api/schema";

export type LogRecord = components["schemas"]["LogOut"];

export const logLevels = ["trace", "debug", "info", "warn", "error", "fatal"] as const;
export type LogLevel = (typeof logLevels)[number];

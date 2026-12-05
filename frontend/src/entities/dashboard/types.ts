import type { components } from "@/shared/api/schema";

export type DashboardConfig = components["schemas"]["DashboardConfigOut"];
export type DashboardInput = components["schemas"]["DashboardIn"];
export type DashboardWidget = components["schemas"]["WidgetIn"];
export type DashboardSummary = components["schemas"]["DashboardOut"];
export type Outcome = components["schemas"]["OutcomeOut"];

export const widgetTypes = [
	"issues",
	"events",
	"transactions",
	"p50",
	"p95",
	"p99",
	"logs",
	"outcomes",
	"metric",
	"issue_status",
	"latency",
	"error_rate",
	"formula",
] as const;
export type WidgetType = (typeof widgetTypes)[number];

export const statsPeriods = ["1h", "24h", "7d", "30d"] as const;
export type StatsPeriod = (typeof statsPeriods)[number];

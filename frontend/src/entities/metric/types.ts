import type { components } from "@/shared/api/schema";

export type MetricPoint = components["schemas"]["MetricPointOut"];
export type MetricSummary = components["schemas"]["MetricSummaryItemOut"];

export function metricId(item: Pick<MetricSummary, "name" | "type" | "unit">) {
	return JSON.stringify([item.name, item.type, item.unit]);
}

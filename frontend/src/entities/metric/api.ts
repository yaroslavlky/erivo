import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap } from "@/shared/api/unwrap";
import type { StatsPeriod } from "@/entities/dashboard/types";

export const metricKeys = {
	points: (org: string, project: string, period: StatsPeriod, metric?: { name: string; type: string; unit: string | null }) =>
		["metrics", org, project, "points", period, metric ?? null] as const,
	summary: (org: string, project: string, period: StatsPeriod) =>
		["metrics", org, project, "summary", period] as const,
};

export const metricPointsQuery = (
	org: string,
	project: string,
	period: StatsPeriod,
	metric?: { name: string; type: string; unit: string | null }
) =>
	queryOptions({
		queryKey: metricKeys.points(org, project, period, metric),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/metrics/", {
					params: { path: { org, project }, query: { period, name: metric?.name, metric_type: metric?.type, unit: metric ? metric.unit ?? "" : undefined, limit: 200 } },
				})
			),
	});

export const metricSummaryQuery = (org: string, project: string, period: StatsPeriod) =>
	queryOptions({
		queryKey: metricKeys.summary(org, project, period),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/metrics/summary/", {
					params: { path: { org, project }, query: { period } },
				})
			),
	});

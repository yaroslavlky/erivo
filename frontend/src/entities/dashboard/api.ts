import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap } from "@/shared/api/unwrap";
import type { DashboardInput, StatsPeriod } from "@/entities/dashboard/types";

export const dashboardKeys = {
	list: (org: string) => ["dashboards", org] as const,
	summary: (org: string, period: StatsPeriod, project?: string, includeIngestion = false) =>
		["dashboards", org, "summary", period, project ?? null, includeIngestion] as const,
	outcomes: (org: string, project?: string) =>
		["outcomes", org, project ?? null] as const,
};

export const dashboardsQuery = (org: string) =>
	queryOptions({
		queryKey: dashboardKeys.list(org),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/dashboards/", {
					params: { path: { org } },
				})
			),
	});

export const dashboardSummaryQuery = (org: string, period: StatsPeriod, project?: string, includeIngestion = false) =>
	queryOptions({
		queryKey: dashboardKeys.summary(org, period, project, includeIngestion),
		queryFn: ({ signal }) =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/dashboard/", {
					params: { path: { org }, query: { period, project, include_ingestion: includeIngestion || undefined } },
					signal,
				})
			),
		refetchInterval: 30_000,
	});

export const organizationOutcomesQuery = (org: string) =>
	queryOptions({
		queryKey: dashboardKeys.outcomes(org),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/stats_v2/", { params: { path: { org } } })
			),
	});

export const projectOutcomesQuery = (org: string, project: string) =>
	queryOptions({
		queryKey: dashboardKeys.outcomes(org, project),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/stats/", {
					params: { path: { org, project } },
				})
			),
	});

export const dashboardApi = {
	update: (org: string, dashboardId: number, body: DashboardInput) =>
		unwrap(apiClient.PUT("/api/0/organizations/{org}/dashboards/{dashboard_id}/", {
			params: { path: { org, dashboard_id: dashboardId } },
			body,
		})),
	create: (org: string, body: DashboardInput) =>
		unwrap(
			apiClient.POST("/api/0/organizations/{org}/dashboards/", {
				params: { path: { org } },
				body,
			})
		),
	remove: (org: string, dashboardId: number) =>
		unwrap(
			apiClient.DELETE("/api/0/organizations/{org}/dashboards/{dashboard_id}/", {
				params: { path: { org, dashboard_id: dashboardId } },
			})
		),
};

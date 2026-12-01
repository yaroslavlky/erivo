import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap } from "@/shared/api/unwrap";
import type { UptimeMonitorInput } from "@/entities/monitor/types";

export const monitorKeys = {
	uptime: (org: string, project: string) => ["uptime", org, project] as const,
	checkIns: (org: string, project?: string) => ["check-ins", org, "cron", project] as const,
	checks: (org: string, slug: string, project: string | undefined, kind: "cron" | "uptime") => ["check-ins", org, kind, project, slug] as const,
};

export const uptimeMonitorsQuery = (org: string, project: string) =>
	queryOptions({
		queryKey: monitorKeys.uptime(org, project),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/uptime-monitors/", {
					params: { path: { org, project } },
				})
			),
	});

export const checkInsQuery = (org: string, project?: string) =>
	queryOptions({
		queryKey: monitorKeys.checkIns(org, project),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/monitors/", {
					params: { path: { org }, query: { limit: 100, project, kind: "cron" } },
				})
			),
		refetchInterval: 30_000,
	});

export const monitorChecksQuery = (org: string, slug: string, project?: string, kind: "cron" | "uptime" = "cron") =>
	queryOptions({
		queryKey: monitorKeys.checks(org, slug, project, kind),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/monitors/{monitor_slug}/checks/", {
					params: { path: { org, monitor_slug: slug }, query: { limit: 100, project, kind } },
				})
			),
	});

export const uptimeApi = {
	update: (org: string, project: string, monitorId: number, body: UptimeMonitorInput) =>
		unwrap(apiClient.PUT("/api/0/projects/{org}/{project}/uptime-monitors/{monitor_id}/", {
			params: { path: { org, project, monitor_id: monitorId } },
			body,
		})),
	create: (org: string, project: string, body: UptimeMonitorInput) =>
		unwrap(
			apiClient.POST("/api/0/projects/{org}/{project}/uptime-monitors/", {
				params: { path: { org, project } },
				body,
			})
		),
	remove: (org: string, project: string, monitorId: number) =>
		unwrap(
			apiClient.DELETE("/api/0/projects/{org}/{project}/uptime-monitors/{monitor_id}/", {
				params: { path: { org, project, monitor_id: monitorId } },
			})
		),
};

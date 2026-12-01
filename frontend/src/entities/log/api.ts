import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrapPage } from "@/shared/api/unwrap";
import type { StatsPeriod } from "@/entities/dashboard/types";

export type LogFilters = {
	level?: string;
	query?: string;
	period?: StatsPeriod;
	cursor?: string;
	trace_id?: string;
};

export const logKeys = {
	list: (org: string, project: string | undefined, filters: LogFilters) =>
		["logs", org, project ?? null, filters] as const,
};

export const logsQuery = (org: string, project: string | undefined, filters: LogFilters) =>
	queryOptions({
		queryKey: logKeys.list(org, project, filters),
		queryFn: ({ signal }) =>
			project
				? unwrapPage(
						apiClient.GET("/api/0/projects/{org}/{project}/logs/", {
							signal,
							params: {
								path: { org, project },
								query: { ...filters, limit: 100 },
							},
						})
					)
				: unwrapPage(
						apiClient.GET("/api/0/organizations/{org}/logs/", {
							signal, params: { path: { org }, query: { ...filters, limit: 100 } },
						})
					),
	});

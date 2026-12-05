import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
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
	stream: (org: string, project: string | undefined, filters: Omit<LogFilters, "cursor">) =>
		["logs", org, project ?? null, "stream", filters] as const,
};

function fetchLogs(org: string, project: string | undefined, filters: LogFilters, signal: AbortSignal, limit = 100) {
	return project
		? unwrapPage(
				apiClient.GET("/api/0/projects/{org}/{project}/logs/", {
					signal,
					params: { path: { org, project }, query: { ...filters, limit } },
				})
			)
		: unwrapPage(
				apiClient.GET("/api/0/organizations/{org}/logs/", {
					signal, params: { path: { org }, query: { ...filters, limit } },
				})
			);
}

export const logsQuery = (org: string, project: string | undefined, filters: LogFilters) =>
	queryOptions({
		queryKey: logKeys.list(org, project, filters),
		queryFn: ({ signal }) => fetchLogs(org, project, filters, signal),
	});

/** Newest first; each page continues from the previous page's `next` cursor. */
export const logsInfiniteQuery = (org: string, project: string | undefined, filters: Omit<LogFilters, "cursor">) =>
	infiniteQueryOptions({
		queryKey: logKeys.stream(org, project, filters),
		initialPageParam: undefined as string | undefined,
		queryFn: ({ signal, pageParam }) => fetchLogs(org, project, { ...filters, cursor: pageParam }, signal, 200),
		getNextPageParam: (page) => page.next ?? undefined,
	});

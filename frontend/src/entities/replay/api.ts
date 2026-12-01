import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap, unwrapPage } from "@/shared/api/unwrap";

type ListFilters = { query?: string; period?: string; cursor?: string };

export const replayKeys = {
	list: (org: string, project: string, filters: ListFilters) => ["replays", org, project, "list", filters] as const,
	detail: (org: string, project: string, replayId: string) =>
		["replays", org, project, replayId] as const,
};

export const replaysQuery = (org: string, project: string, filters: ListFilters) =>
	queryOptions({
		queryKey: replayKeys.list(org, project, filters),
		queryFn: ({ signal }) =>
			unwrapPage(
				apiClient.GET("/api/0/projects/{org}/{project}/replays/", {
					params: { path: { org, project }, query: { ...filters, limit: 50 } }, signal,
				})
			),
	});

export const replayQuery = (org: string, project: string, replayId: string) =>
	queryOptions({
		queryKey: replayKeys.detail(org, project, replayId),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/replays/{replay_id}/", {
					params: { path: { org, project, replay_id: replayId } },
				})
			),
	});

import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap, unwrapPage } from "@/shared/api/unwrap";

type ListFilters = { query?: string; period?: string; cursor?: string };

export const profileKeys = {
	list: (org: string, project: string, filters: ListFilters) => ["profiles", org, project, "list", filters] as const,
	detail: (org: string, project: string, profileId: string) =>
		["profiles", org, project, profileId] as const,
};

export const profilesQuery = (org: string, project: string, filters: ListFilters) =>
	queryOptions({
		queryKey: profileKeys.list(org, project, filters),
		queryFn: ({ signal }) =>
			unwrapPage(
				apiClient.GET("/api/0/projects/{org}/{project}/profiles/", {
					params: { path: { org, project }, query: { ...filters, limit: 50 } }, signal,
				})
			),
	});

export const profileQuery = (org: string, project: string, profileId: string) =>
	queryOptions({
		queryKey: profileKeys.detail(org, project, profileId),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/profiles/{profile_id}/", {
					params: { path: { org, project, profile_id: profileId } },
				})
			),
	});

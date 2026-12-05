import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap, unwrapPage } from "@/shared/api/unwrap";
import type {
	IssueListFilters,
	IssueMerge,
	IssueUpdate,
	IssueViewInput,
} from "@/entities/issue/types";

export const issueKeys = {
	list: (org: string, filters: IssueListFilters, cursor?: string) =>
		["issues", org, "list", filters, cursor ?? null] as const,
	listRoot: (org: string) => ["issues", org, "list"] as const,
	detail: (org: string, issueId: string) => ["issues", org, issueId] as const,
	events: (org: string, issueId: string) => ["issues", org, issueId, "events"] as const,
	event: (org: string, issueId: string, eventId: string) =>
		["issues", org, issueId, "events", eventId] as const,
	tags: (org: string, issueId: string) => ["issues", org, issueId, "tags"] as const,
	tagValues: (issueId: string, key: string) => ["issues", issueId, "tags", key] as const,
	comments: (org: string, issueId: string) => ["issues", org, issueId, "comments"] as const,
	userReports: (org: string, issueId: string) =>
		["issues", org, issueId, "user-reports"] as const,
	stats: (issueId: string) => ["issues", issueId, "stats"] as const,
	views: (org: string) => ["issues", org, "views"] as const,
};

export const issuesQuery = (org: string, filters: IssueListFilters, cursor?: string) =>
	queryOptions({
		queryKey: issueKeys.list(org, filters, cursor),
		queryFn: ({ signal }) =>
			unwrapPage(
				apiClient.GET("/api/0/organizations/{org}/issues/", {
					signal,
					params: {
						path: { org },
						query: {
							query: filters.query,
							project: filters.projects,
							environment: filters.environments,
							statsPeriod: filters.statsPeriod,
							sort: filters.sort,
							cursor,
							limit: filters.limit ?? 25,
						},
					},
				})
			),
	});

export const issueQuery = (org: string, issueId: string) =>
	queryOptions({
		queryKey: issueKeys.detail(org, issueId),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/issues/{issue_id}/", {
					params: { path: { org, issue_id: Number(issueId) } },
				})
			),
	});

export const issueEventsQuery = (org: string, issueId: string) =>
	queryOptions({
		queryKey: issueKeys.events(org, issueId),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/issues/{issue_id}/events/", {
					params: { path: { org, issue_id: Number(issueId) }, query: { limit: 20 } },
				})
			),
	});

export const issueEventQuery = (org: string, issueId: string, eventId: string) =>
	queryOptions({
		queryKey: issueKeys.event(org, issueId, eventId),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/issues/{issue_id}/events/{event_id}/", {
					params: { path: { org, issue_id: Number(issueId), event_id: eventId } },
				})
			),
	});

export const issueTagsQuery = (org: string, issueId: string) =>
	queryOptions({
		queryKey: issueKeys.tags(org, issueId),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/issues/{issue_id}/tags/", {
					params: { path: { org, issue_id: Number(issueId) } },
				})
			),
	});

export const issueTagValuesQuery = (issueId: string, key: string) =>
	queryOptions({
		queryKey: issueKeys.tagValues(issueId, key),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/issues/{issue_id}/tags/{key}/values/", {
					params: { path: { issue_id: Number(issueId), key } },
				})
			),
	});

export const issueCommentsQuery = (org: string, issueId: string) =>
	queryOptions({
		queryKey: issueKeys.comments(org, issueId),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/issues/{issue_id}/comments/", {
					params: { path: { org, issue_id: Number(issueId) } },
				})
			),
	});

export const issueUserReportsQuery = (org: string, issueId: string) =>
	queryOptions({
		queryKey: issueKeys.userReports(org, issueId),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/issues/{issue_id}/user-reports/", {
					params: { path: { org, issue_id: Number(issueId) }, query: { limit: 20 } },
				})
			),
	});

export const issueStatsQuery = (issueId: string) =>
	queryOptions({
		queryKey: issueKeys.stats(issueId),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/issues/{issue_id}/stats/", {
					params: { path: { issue_id: Number(issueId) } },
				})
			),
	});

export const issueViewsQuery = (org: string) =>
	queryOptions({
		queryKey: issueKeys.views(org),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/organizations/{org}/views/", { params: { path: { org } } })
			),
	});

export const issueApi = {
	update: (org: string, issueId: string, body: IssueUpdate) =>
		unwrap(
			apiClient.PUT("/api/0/organizations/{org}/issues/{issue_id}/", {
				params: { path: { org, issue_id: Number(issueId) } },
				body,
			})
		),
	bulkUpdate: (org: string, ids: number[], body: IssueUpdate) =>
		unwrap(
			apiClient.PUT("/api/0/organizations/{org}/issues/", {
				params: { path: { org }, query: { id: ids } },
				body,
			})
		),
	bulkRemove: (org: string, ids: number[]) =>
		unwrap(
			apiClient.DELETE("/api/0/organizations/{org}/issues/", {
				params: { path: { org }, query: { id: ids } },
			})
		),
	remove: (org: string, issueId: string) =>
		unwrap(
			apiClient.DELETE("/api/0/organizations/{org}/issues/{issue_id}/", {
				params: { path: { org, issue_id: Number(issueId) } },
			})
		),
	merge: (org: string, body: IssueMerge) =>
		unwrap(
			apiClient.POST("/api/0/organizations/{org}/issues/merge/", {
				params: { path: { org } },
				body,
			})
		),
	addComment: (org: string, issueId: string, body: string) =>
		unwrap(
			apiClient.POST("/api/0/organizations/{org}/issues/{issue_id}/comments/", {
				params: { path: { org, issue_id: Number(issueId) } },
				body: { body },
			})
		),
	removeComment: (org: string, issueId: string, commentId: number) =>
		unwrap(
			apiClient.DELETE("/api/0/organizations/{org}/issues/{issue_id}/comments/{comment_id}/", {
				params: { path: { org, issue_id: Number(issueId), comment_id: commentId } },
			})
		),
	createView: (org: string, body: IssueViewInput) =>
		unwrap(
			apiClient.POST("/api/0/organizations/{org}/views/", {
				params: { path: { org } },
				body,
			})
		),
	removeView: (org: string, viewId: number) =>
		unwrap(
			apiClient.DELETE("/api/0/organizations/{org}/views/{view_id}/", {
				params: { path: { org, view_id: viewId } },
			})
		),
};

export const issueFilterValuesQuery = (org: string, project: string[], key?: string) =>
	queryOptions({
		queryKey: ["issues", org, "filter-values", project, key ?? null] as const,
		queryFn: ({ signal }) => unwrap(apiClient.GET("/api/0/organizations/{org}/issues/filter-values/", {
			params: { path: { org }, query: { project: project.length ? project : undefined, key } },
			signal,
		})),
	});

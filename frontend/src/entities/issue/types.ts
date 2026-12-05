import type { components } from "@/shared/api/schema";

export type Issue = components["schemas"]["IssueOut"];
export type IssueEvent = components["schemas"]["EventOut"];
export type Comment = components["schemas"]["CommentOut"];
export type TagSummary = components["schemas"]["TagSummaryOut"];
export type TagValue = components["schemas"]["TagValueOut"];
export type UserReport = components["schemas"]["UserReportOut"];
export type IssueView = components["schemas"]["ViewOut"];
export type IssueViewInput = components["schemas"]["ViewIn"];
export type IssueUpdate = components["schemas"]["IssueUpdate"];
export type IssueMerge = components["schemas"]["IssueMergeIn"];

export const issueStatuses = ["unresolved", "resolved", "ignored"] as const;
export type IssueStatus = (typeof issueStatuses)[number];

export const issueSorts = ["date", "new", "freq", "user"] as const;
export type IssueSort = (typeof issueSorts)[number];

export type IssueListFilters = {
	query?: string;
	projects?: string[];
	environments?: string[];
	statsPeriod?: string;
	sort?: IssueSort;
	limit?: number;
};

export type LiveIssueChange = {
	id: string;
	projectId: string;
	type: "issue.created" | "issue.updated";
	count: number;
};

export type LiveBatch = {
	type: "batch";
	issues: LiveIssueChange[];
};

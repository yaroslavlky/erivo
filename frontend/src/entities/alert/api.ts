import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap } from "@/shared/api/unwrap";
import type { AlertRuleInput } from "@/entities/alert/types";

export const alertKeys = {
	rules: (org: string, project: string) => ["alerts", org, project, "rules"] as const,
	deliveries: (org: string, project: string) => ["alerts", org, project, "deliveries"] as const,
};

export const alertRulesQuery = (org: string, project: string) =>
	queryOptions({
		queryKey: alertKeys.rules(org, project),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/rules/", {
					params: { path: { org, project } },
				})
			),
	});

export const alertDeliveriesQuery = (org: string, project: string) =>
	queryOptions({
		queryKey: alertKeys.deliveries(org, project),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/deliveries/", {
					params: { path: { org, project } },
				})
			),
		refetchInterval: 15_000,
	});

export const alertRuleApi = {
	create: (org: string, project: string, body: AlertRuleInput) =>
		unwrap(
			apiClient.POST("/api/0/projects/{org}/{project}/rules/", {
				params: { path: { org, project } },
				body,
			})
		),
	update: (org: string, project: string, ruleId: number, body: AlertRuleInput) =>
		unwrap(
			apiClient.PUT("/api/0/projects/{org}/{project}/rules/{rule_id}/", {
				params: { path: { org, project, rule_id: ruleId } },
				body,
			})
		),
	remove: (org: string, project: string, ruleId: number) =>
		unwrap(
			apiClient.DELETE("/api/0/projects/{org}/{project}/rules/{rule_id}/", {
				params: { path: { org, project, rule_id: ruleId } },
			})
		),
	test: (org: string, project: string, ruleId: number) =>
		unwrap(
			apiClient.POST("/api/0/projects/{org}/{project}/rules/{rule_id}/test/", {
				params: { path: { org, project, rule_id: ruleId } },
			})
		),
};

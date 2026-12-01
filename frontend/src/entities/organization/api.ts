import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap } from "@/shared/api/unwrap";
import type { components } from "@/shared/api/schema";
import type { InvitationRole } from "@/entities/organization/types";

type OrganizationCreate = components["schemas"]["OrganizationCreate"];
type OrganizationUpdate = components["schemas"]["OrganizationUpdate"];

export const organizationKeys = {
	all: ["organizations"] as const,
	detail: (org: string) => ["organizations", org] as const,
	members: (org: string) => ["organizations", org, "members"] as const,
};

export const organizationsQuery = () =>
	queryOptions({
		queryKey: organizationKeys.all,
		queryFn: () => unwrap(apiClient.GET("/api/0/organizations/")),
	});

export const organizationQuery = (org: string) =>
	queryOptions({
		queryKey: organizationKeys.detail(org),
		queryFn: () =>
			unwrap(apiClient.GET("/api/0/organizations/{org}/", { params: { path: { org } } })),
	});

export const membersQuery = (org: string) =>
	queryOptions({
		queryKey: organizationKeys.members(org),
		queryFn: () =>
			unwrap(apiClient.GET("/api/0/organizations/{org}/members/", { params: { path: { org } } })),
	});

export const organizationApi = {
	create: (body: OrganizationCreate) =>
		unwrap(apiClient.POST("/api/0/organizations/", { body })),
	update: (org: string, body: OrganizationUpdate) =>
		unwrap(
			apiClient.PUT("/api/0/organizations/{org}/", { params: { path: { org } }, body })
		),
	invite: (org: string, email: string, role: InvitationRole) =>
		unwrap(
			apiClient.POST("/api/0/organizations/{org}/members/", {
				params: { path: { org } },
				body: { email, role },
			})
		),
	updateMember: (org: string, memberId: number, role: InvitationRole) =>
		unwrap(
			apiClient.PUT("/api/0/organizations/{org}/members/{member_id}/", {
				params: { path: { org, member_id: memberId } },
				body: { role },
			})
		),
	removeMember: (org: string, memberId: number) =>
		unwrap(
			apiClient.DELETE("/api/0/organizations/{org}/members/{member_id}/", {
				params: { path: { org, member_id: memberId } },
			})
		),
	acceptInvitation: (token: string) =>
		unwrap(apiClient.POST("/api/0/invitations/accept/", { body: { token } })),
};

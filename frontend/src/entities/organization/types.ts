import type { components } from "@/shared/api/schema";

export type OrganizationSummary = components["schemas"]["OrganizationSummary"];
export type Organization = components["schemas"]["OrganizationDetail"];
export type Member = components["schemas"]["MemberOut"];
export type Invitation = components["schemas"]["InvitationOut"];
export type InvitationRole = "manager" | "member";

export const organizationRoles = ["owner", "manager", "member"] as const;
export type OrganizationRole = (typeof organizationRoles)[number];

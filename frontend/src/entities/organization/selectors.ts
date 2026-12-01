import type { OrganizationRole } from "@/entities/organization/types";

export function canManageOrganization(role: string | null | undefined) {
	return role === "owner" || role === "manager";
}

export function isOrganizationOwner(role: string | null | undefined) {
	return role === "owner";
}

export function canChangeMemberRole(
	viewerRole: string | null | undefined,
	memberRole: OrganizationRole
) {
	return viewerRole === "owner" && memberRole !== "owner";
}

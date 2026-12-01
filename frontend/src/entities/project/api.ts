import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap } from "@/shared/api/unwrap";
import type {
	KeyInput,
	OwnershipInput,
	ProjectCreate,
	ProjectUpdate,
} from "@/entities/project/types";

export const projectKeys = {
	list: (org: string) => ["projects", org] as const,
	detail: (org: string, project: string) => ["projects", org, project] as const,
	keys: (org: string, project: string) => ["projects", org, project, "keys"] as const,
	ownership: (org: string, project: string) => ["projects", org, project, "ownership"] as const,
	debugFiles: (org: string, project: string) =>
		["projects", org, project, "debug-files"] as const,
};

export const projectsQuery = (org: string) =>
	queryOptions({
		queryKey: projectKeys.list(org),
		queryFn: () =>
			unwrap(apiClient.GET("/api/0/organizations/{org}/projects/", { params: { path: { org } } })),
	});

export const projectQuery = (org: string, project: string) =>
	queryOptions({
		queryKey: projectKeys.detail(org, project),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/", {
					params: { path: { org, project } },
				})
			),
	});

export const projectKeysQuery = (org: string, project: string) =>
	queryOptions({
		queryKey: projectKeys.keys(org, project),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/keys/", {
					params: { path: { org, project } },
				})
			),
	});

export const ownershipQuery = (org: string, project: string) =>
	queryOptions({
		queryKey: projectKeys.ownership(org, project),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/ownership/", {
					params: { path: { org, project } },
				})
			),
	});

export const debugFilesQuery = (org: string, project: string) =>
	queryOptions({
		queryKey: projectKeys.debugFiles(org, project),
		queryFn: () =>
			unwrap(
				apiClient.GET("/api/0/projects/{org}/{project}/debug-files/", {
					params: { path: { org, project } },
				})
			),
	});

export const projectApi = {
	create: (org: string, body: ProjectCreate) =>
		unwrap(
			apiClient.POST("/api/0/organizations/{org}/projects/", {
				params: { path: { org } },
				body,
			})
		),
	update: (org: string, project: string, body: ProjectUpdate) =>
		unwrap(
			apiClient.PUT("/api/0/projects/{org}/{project}/", {
				params: { path: { org, project } },
				body,
			})
		),
	remove: (org: string, project: string) =>
		unwrap(
			apiClient.DELETE("/api/0/projects/{org}/{project}/", {
				params: { path: { org, project } },
			})
		),
	createKey: (org: string, project: string, body: KeyInput) =>
		unwrap(
			apiClient.POST("/api/0/projects/{org}/{project}/keys/", {
				params: { path: { org, project } },
				body,
			})
		),
	updateKey: (org: string, project: string, keyId: string, body: KeyInput) =>
		unwrap(
			apiClient.PUT("/api/0/projects/{org}/{project}/keys/{key_id}/", {
				params: { path: { org, project, key_id: Number(keyId) } },
				body,
			})
		),
	removeKey: (org: string, project: string, keyId: string) =>
		unwrap(
			apiClient.DELETE("/api/0/projects/{org}/{project}/keys/{key_id}/", {
				params: { path: { org, project, key_id: Number(keyId) } },
			})
		),
	createOwnership: (org: string, project: string, body: OwnershipInput) =>
		unwrap(
			apiClient.POST("/api/0/projects/{org}/{project}/ownership/", {
				params: { path: { org, project } },
				body,
			})
		),
	removeOwnership: (org: string, project: string, ruleId: number) =>
		unwrap(
			apiClient.DELETE("/api/0/projects/{org}/{project}/ownership/{rule_id}/", {
				params: { path: { org, project, rule_id: ruleId } },
			})
		),
	uploadDebugFile: (org: string, project: string, file: File) =>
		unwrap(
			apiClient.POST("/api/0/projects/{org}/{project}/debug-files/", {
				params: { path: { org, project } },
				body: { file: file as unknown as string },
				bodySerializer: (body) => {
					const form = new FormData();
					form.append("file", body.file as unknown as Blob);
					return form;
				},
			})
		),
	removeDebugFile: (org: string, project: string, fileId: number) =>
		unwrap(
			apiClient.DELETE("/api/0/projects/{org}/{project}/debug-files/{file_id}/", {
				params: { path: { org, project, file_id: fileId } },
			})
		),
};

import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/shared/api/client";
import { unwrap } from "@/shared/api/unwrap";
import type { ApiTokenScope, Credentials } from "@/entities/session/types";

export const sessionKeys = {
	me: ["session", "me"] as const,
	tokens: ["session", "tokens"] as const,
};

export const meQuery = () =>
	queryOptions({
		queryKey: sessionKeys.me,
		queryFn: () => unwrap(apiClient.GET("/api/0/auth/me/")),
		staleTime: 60_000,
	});

export const apiTokensQuery = () =>
	queryOptions({
		queryKey: sessionKeys.tokens,
		queryFn: () => unwrap(apiClient.GET("/api/0/auth/tokens/")),
	});

export const sessionApi = {
	login: (body: Credentials) => unwrap(apiClient.POST("/api/0/auth/login/", { body })),
	register: (body: Credentials) => unwrap(apiClient.POST("/api/0/auth/register/", { body })),
	logout: () => unwrap(apiClient.POST("/api/0/auth/logout/")),
	createToken: (name: string, scopes: ApiTokenScope[]) =>
		unwrap(apiClient.POST("/api/0/auth/tokens/", { body: { name, scopes } })),
	revokeToken: (tokenId: number) =>
		unwrap(
			apiClient.DELETE("/api/0/auth/tokens/{token_id}/", {
				params: { path: { token_id: tokenId } },
			})
		),
};

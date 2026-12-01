import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "@/shared/api/schema";
import { clearToken, getToken } from "@/shared/api/token";

import { saveAuthReturn } from "@/shared/lib/auth-return";

export const apiBaseUrl = import.meta.env.PUBLIC_API_URL ?? "";

const LOGIN_PATH = "/api/0/auth/login/";

const authMiddleware: Middleware = {
	onRequest({ request }) {
		const token = getToken();
		if (token) {
			request.headers.set("Authorization", `Bearer ${token}`);
		}
		return request;
	},
	onResponse({ request, response }) {
		if (response.status === 401 && !request.url.endsWith(LOGIN_PATH) && getToken()) {
			clearToken();
			if (!["/login", "/register"].includes(window.location.pathname)) {
				saveAuthReturn(window.location.pathname + window.location.search + window.location.hash);
				window.location.replace("/login");
			}
		}
		return response;
	},
};

export const apiClient = createClient<paths>({ baseUrl: apiBaseUrl });
apiClient.use(authMiddleware);

export type Page<T> = {
	items: T[];
	next: string | null;
	previous: string | null;
};

type ApiResult<T> = {
	data?: T;
	error?: unknown;
	response: Response;
};

export class ApiError extends Error {
	readonly status: number;
	readonly code: string;

	constructor(status: number, code: string, message: string) {
		super(message);
		this.name = "ApiError";
		this.status = status;
		this.code = code;
	}
}

function toApiError(response: Response, error: unknown) {
	const body = (error ?? {}) as { code?: unknown; detail?: unknown };
	const message =
		typeof body.detail === "string" ? body.detail : response.statusText || "Request failed";
	const code = typeof body.code === "string" ? body.code : "unknown";
	return new ApiError(response.status, code, message);
}

export async function unwrap<T>(request: Promise<ApiResult<T>>): Promise<T> {
	const { data, error, response } = await request;
	if (error !== undefined) {
		throw toApiError(response, error);
	}
	return data as T;
}

const LINK_PATTERN = /<[^>]*>;\s*rel="(\w+)";\s*results="(true|false)";\s*cursor="([^"]*)"/g;

export async function unwrapPage<T>(request: Promise<ApiResult<T[]>>): Promise<Page<T>> {
	const { data, error, response } = await request;
	if (error !== undefined) {
		throw toApiError(response, error);
	}
	const links = new Map<string, { cursor: string; results: boolean }>();
	for (const match of response.headers.get("Link")?.matchAll(LINK_PATTERN) ?? []) {
		links.set(match[1], { results: match[2] === "true", cursor: match[3] });
	}
	return {
		items: data ?? [],
		next: cursorOf(links.get("next")),
		previous: cursorOf(links.get("previous")),
	};
}

function cursorOf(link: { cursor: string; results: boolean } | undefined) {
	return link?.results && link.cursor ? link.cursor : null;
}

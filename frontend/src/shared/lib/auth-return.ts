const returnKey = "erivo.auth.return";

export function getAuthReturn(state: unknown) {
	const from = typeof state === "object" && state !== null && "from" in state ? state.from : null;
	const path = typeof from === "string" ? from : sessionStorage.getItem(returnKey);
	return path?.startsWith("/") && !/^\/[\\/]/.test(path) ? path : "/";
}

export function saveAuthReturn(path: string) {
	sessionStorage.setItem(returnKey, path);
}

export function clearAuthReturn() {
	sessionStorage.removeItem(returnKey);
}

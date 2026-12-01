import { useSearchParams } from "react-router";

type Filters = Record<string, string | string[] | null | undefined>;

export function useUrlFilters() {
	const [params, setParams] = useSearchParams();

	function withFilters(values: Filters) {
		const next = new URLSearchParams(params);
		for (const [key, value] of Object.entries(values)) {
			next.delete(key);
			if (Array.isArray(value)) {
				for (const item of value) next.append(key, item);
			} else if (value != null) {
				next.set(key, value);
			}
		}
		return next;
	}

	return {
		params,
		apply: (values: Filters, replace = false) => setParams(withFilters({ cursor: undefined, ...values }), { replace, preventScrollReset: true }),
		cursorHref: (cursor: string) => `?${withFilters({ cursor })}`,
	};
}

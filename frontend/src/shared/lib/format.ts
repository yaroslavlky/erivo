const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	["year", 31_536_000],
	["month", 2_592_000],
	["day", 86_400],
	["hour", 3_600],
	["minute", 60],
];

export function formatNumber(value: number, locale: string) {
	return new Intl.NumberFormat(locale).format(value);
}

export function formatPercent(value: number, locale: string) {
	return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
		value
	);
}

export function parseApiDate(value: string) {
	return Date.parse(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value) ? `${value.replace(" ", "T")}Z` : value);
}

export function formatDateTime(value: string, locale: string) {
	const timestamp = parseApiDate(value);
	return Number.isFinite(timestamp) ? new Intl.DateTimeFormat(locale, {
		dateStyle: "medium",
		timeStyle: "medium",
	}).format(timestamp) : "—";
}

export function formatRelativeTime(value: string, locale: string) {
	const seconds = (parseApiDate(value) - Date.now()) / 1000;
	if (!Number.isFinite(seconds)) return "—";
	const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
	for (const [unit, size] of RELATIVE_UNITS) {
		if (Math.abs(seconds) >= size) {
			return formatter.format(Math.round(seconds / size), unit);
		}
	}
	return formatter.format(Math.round(seconds), "second");
}

export function formatDuration(ms: number | null | undefined, locale: string) {
	if (ms == null) {
		return "—";
	}
	const useSeconds = ms >= 1000;
	return new Intl.NumberFormat(locale, {
		style: "unit",
		unit: useSeconds ? "second" : "millisecond",
		maximumFractionDigits: 2,
	}).format(useSeconds ? ms / 1000 : ms);
}

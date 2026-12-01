export function asRecord(value: unknown): Record<string, unknown> | undefined {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? value as Record<string, unknown>
		: undefined;
}

export function records(value: unknown): Record<string, unknown>[] {
	return Array.isArray(value) ? value.flatMap((item) => {
		const record = asRecord(item);
		return record ? [record] : [];
	}) : [];
}

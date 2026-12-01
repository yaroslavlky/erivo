const secondsPerHour = 3600;

export function hourlyActivity(stats: number[][], now = Date.now()) {
	const last = Math.floor(now / (secondsPerHour * 1000)) * secondsPerHour;
	const counts = new Map(stats.map(([timestamp, count]) => [timestamp, count]));
	return Array.from({ length: 24 }, (_, index) => {
		const timestamp = last - (23 - index) * secondsPerHour;
		return { at: timestamp * 1000, value: counts.get(timestamp) ?? 0 };
	});
}

import { StatCard as OvertrueStatCard } from "@/components/overtrue/stat-card";

export function StatCard({
	label,
	value,
	hint,
}: {
	label: string;
	value: string | number;
	hint?: string;
}) {
	return <OvertrueStatCard title={label} value={value} description={hint} />;
}

import { StatusBadge as OvertrueStatusBadge } from "@/components/overtrue/status-badge";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const variantByTone = {
	success: "success",
	warning: "warning",
	danger: "error",
	info: "info",
	neutral: "neutral",
} as const;

export function StatusBadge({
	tone = "neutral",
	live,
	children,
}: {
	tone?: Tone;
	live?: boolean;
	children: React.ReactNode;
}) {
	return (
		<OvertrueStatusBadge variant={variantByTone[tone]} live={live}>
			{children}
		</OvertrueStatusBadge>
	);
}

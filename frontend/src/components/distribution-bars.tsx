import { Link } from "react-router";
import { Button } from "@/shared/ui/button";

export type DistributionItem = {
	key: string;
	label: string;
	value: number;
	formatted: string;
	detail?: string;
	to?: string;
	current?: boolean;
	color?: string;
};

export function DistributionBars({ items, maximum }: { items: DistributionItem[]; maximum?: number }) {
	const scale = maximum ?? Math.max(0, ...items.map(({ value }) => value));
	return (
		<ul className="grid gap-1">
			{items.map(({ key, label, value, formatted, detail, to, current, color }) => {
				const content = (
					<>
						<span className="flex items-center justify-between gap-3">
							<span className="truncate" title={label}>{label}</span>
							<span className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
								{detail && <span className="text-muted-foreground">{detail}</span>}
								<span className="font-semibold">{formatted}</span>
							</span>
						</span>
						<span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
							<span className="block h-full rounded-full transition-[width] motion-reduce:transition-none" style={{
								width: `${scale > 0 ? Math.min(value / scale, 1) * 100 : 0}%`,
								background: color ?? "var(--chart-1)",
							}} />
						</span>
					</>
				);
				return (
					<li key={key} className="min-w-0">
						{to ? (
							<Button asChild variant={current ? "secondary" : "ghost"} className="block h-auto w-full rounded-lg px-2.5 py-2 text-left">
								<Link to={to} aria-current={current ? "true" : undefined}>{content}</Link>
							</Button>
						) : <div className="px-2.5 py-2 text-sm">{content}</div>}
					</li>
				);
			})}
		</ul>
	);
}

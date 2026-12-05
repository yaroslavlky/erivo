import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Area, AreaChart, Bar, Brush, CartesianGrid, ComposedChart, XAxis, YAxis } from "recharts";
import { Button } from "@/shared/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/shared/ui/chart";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { cn } from "@/shared/lib/utils";

export type SeriesPoint = { at: number; value: number | null };

export function TimeSeriesChart({
	data,
	label,
	className,
	variant = "area",
	explore = false,
	timeZone,
	color = "var(--chart-1)",
	formatValue,
}: {
	data: SeriesPoint[];
	label: string;
	className?: string;
	variant?: "area" | "bars";
	explore?: boolean;
	timeZone?: string;
	color?: string;
	formatValue?: (value: number) => string;
}) {
	const { t, i18n } = useTranslation();
	const format = useFormatters();
	const valueText = formatValue ?? format.number;
	const gradient = useId();
	const config = { value: { label, color } } satisfies ChartConfig;
	const [window, setWindow] = useState<{ start: number; end: number }>();
	const last = data.length - 1;
	const start = Math.min(window?.start ?? 0, last);
	const end = Math.min(window?.end ?? last, last);
	const showBrush = explore && data.length >= 4;
	const zoomed = showBrush && (start > 0 || end < last);
	const day = 86_400_000;
	const spansDays = data[end]?.at - data[start]?.at >= day;
	const dailyPoints = data[1]?.at - data[0]?.at >= day;
	const tickFormat = new Intl.DateTimeFormat(i18n.language, {
		timeZone,
		...(spansDays || dailyPoints ? { month: "short", day: "numeric" } : {}),
		...(dailyPoints ? {} : { hour: "2-digit", minute: "2-digit" }),
	});
	const bucketFormat = timeZone && new Intl.DateTimeFormat(i18n.language, {
		timeZone,
		dateStyle: "medium",
		...(dailyPoints ? {} : { timeStyle: "short" }),
	});
	const tick = (at: number) => Number.isFinite(at) ? tickFormat.format(at) : "";
	const fullDate = (at: number) => {
		if (!Number.isFinite(at)) return "";
		return bucketFormat ? bucketFormat.format(at) : format.dateTime(new Date(at).toISOString());
	};

	if (!data.length) return null;

	return (
		<div className="min-w-0">
			<ChartContainer config={config} className={cn("h-64 w-full aspect-auto", className)} aria-label={label}>
				<ComposedChart data={data} margin={{ left: 0, right: 12, top: 8 }} accessibilityLayer>
					<defs>
						<linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
							<stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.45} />
							<stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.035} />
						</linearGradient>
					</defs>
					<CartesianGrid vertical={false} strokeDasharray="3 4" />
					<XAxis dataKey="at" type={variant === "area" && end > start ? "number" : "category"} domain={["dataMin", "dataMax"]} tickFormatter={tick} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={32} />
					<YAxis tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} width={46} allowDecimals={variant !== "bars" || Boolean(formatValue)} tickFormatter={valueText} />
					<ChartTooltip content={<ChartTooltipContent
						labelClassName="text-muted-foreground"
						labelFormatter={(_, payload) => fullDate(Number(payload[0]?.payload?.at))}
						formatter={(value) => (
							<div className="flex w-full items-center gap-2">
								<span aria-hidden="true" className="size-2 shrink-0 rounded-sm bg-(--color-value)" />
								<span>{label}</span>
								<strong className="ml-auto tabular-nums">{valueText(Number(value))}</strong>
							</div>
						)}
					/>} />
					{variant === "bars"
						? <Bar dataKey="value" fill="var(--color-value)" radius={[3, 3, 0, 0]} maxBarSize={24} isAnimationActive={false} />
						: <Area dataKey="value" type="linear" stroke="var(--color-value)" strokeWidth={2} fill={`url(#${gradient})`} dot={end - start < 8} activeDot={{ r: 5 }} isAnimationActive={false} />}
					{showBrush && <Brush
						dataKey="at"
						ariaLabel={t("chart.range")}
						className="[&_.recharts-brush-texts]:hidden"
						travellerWidth={10}
						height={26}
						stroke="var(--muted-foreground)"
						fill="var(--background)"
						startIndex={start}
						endIndex={end}
						onChange={({ startIndex, endIndex }) => setWindow({ start: startIndex, end: endIndex })}
					>
						<AreaChart>
							<Area dataKey="value" type="linear" stroke="var(--color-value)" fill="var(--color-value)" fillOpacity={0.24} strokeWidth={1} isAnimationActive={false} />
						</AreaChart>
					</Brush>}
				</ComposedChart>
			</ChartContainer>
			{showBrush && <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
				<span>{zoomed ? `${fullDate(data[start].at)} – ${fullDate(data[end].at)}` : t("chart.rangeHelp")}</span>
				{zoomed && <Button variant="outline" type="button" size="xs" onClick={() => setWindow(undefined)}>{t("chart.resetRange")}</Button>}
			</div>}
		</div>
	);
}

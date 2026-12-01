import { useFormatters } from "@/shared/hooks/use-formatters";

export function RelativeTime({ value }: { value: string | null | undefined }) {
	const format = useFormatters();
	if (!value) {
		return <span className="text-muted-foreground">—</span>;
	}
	return (
		<time dateTime={value} title={format.dateTime(value)} className="whitespace-nowrap">
			{format.relative(value)}
		</time>
	);
}

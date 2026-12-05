import Anser from "anser";
import { useMemo } from "react";
import { cn } from "@/shared/lib/utils";

const ANSI_COLORS: Record<string, string> = {
	"ansi-black": "text-foreground",
	"ansi-red": "text-level-error",
	"ansi-green": "text-success",
	"ansi-yellow": "text-warning",
	"ansi-blue": "text-info",
	"ansi-magenta": "text-chart-3",
	"ansi-cyan": "text-chart-2",
	"ansi-white": "text-foreground",
	"ansi-bright-black": "text-muted-foreground",
	"ansi-bright-red": "text-level-error",
	"ansi-bright-green": "text-success",
	"ansi-bright-yellow": "text-warning",
	"ansi-bright-blue": "text-info",
	"ansi-bright-magenta": "text-chart-3",
	"ansi-bright-cyan": "text-chart-2",
	"ansi-bright-white": "text-foreground",
};

const ESCAPE = "\u001b[";

export function stripAnsi(value: string) {
	return value.includes(ESCAPE) ? Anser.ansiToText(value) : value;
}

/** Renders ANSI SGR colors with theme tokens; plain strings skip the parser. */
export function AnsiText({ value }: { value: string }) {
	const parts = useMemo(
		() => (value.includes(ESCAPE) ? Anser.ansiToJson(value, { json: true, use_classes: true, remove_empty: true }) : null),
		[value],
	);
	if (!parts) return <>{value}</>;
	return (
		<>
			{parts.map((part, index) => {
				const decorations = part.decorations ?? [];
				return (
					<span
						key={index}
						className={cn(
							part.fg && ANSI_COLORS[part.fg],
							decorations.includes("bold") && "font-semibold",
							decorations.includes("dim") && "opacity-70",
							decorations.includes("italic") && "italic",
							decorations.includes("underline") && "underline",
						)}
					>
						{part.content}
					</span>
				);
			})}
		</>
	);
}

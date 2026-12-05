import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

const tones = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

function toneFor(seed: string) {
	let hash = 0;
	for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return tones[hash % tones.length];
}

/** The tint follows the slug across screens. */
export function EntityAvatar({ name, seed = name, size = "md", children }: {
	name: string;
	seed?: string;
	size?: "xs" | "sm" | "md";
	children?: ReactNode;
}) {
	const tone = toneFor(seed);
	return (
		<span
			aria-hidden="true"
			className={cn(
				"inline-flex shrink-0 items-center justify-center rounded-md font-semibold uppercase [&>svg]:size-[62%]!",
				size === "xs" && "size-4 rounded-[4px] text-[9px]",
				size === "sm" && "size-5 text-[10px]",
				size === "md" && "size-7 text-xs",
			)}
			style={{ color: tone, background: `color-mix(in oklab, ${tone} 18%, transparent)` }}
		>
			{children ?? (name.trim().charAt(0) || "?")}
		</span>
	);
}

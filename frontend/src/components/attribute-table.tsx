import { useCopy } from "@siberiacancode/reactuse";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CheckReadIcon } from "@solar-icons/react/linear/check-read";
import { CopyIcon } from "@solar-icons/react/linear/copy";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { SearchField } from "@/components/search-field";

export type AttributeRow = { key: string; value: unknown; action?: ReactNode };

/** Flattens nested objects into dotted keys: `{ http: { method: "GET" } }` → `http.method`. */
export function flattenAttributes(value: unknown, prefix = "", out: AttributeRow[] = []): AttributeRow[] {
	if (value && typeof value === "object" && !Array.isArray(value)) {
		const entries = Object.entries(value as Record<string, unknown>);
		if (entries.length === 0 && prefix) out.push({ key: prefix, value: {} });
		for (const [key, nested] of entries) flattenAttributes(nested, prefix ? `${prefix}.${key}` : key, out);
	} else if (prefix) {
		out.push({ key: prefix, value });
	}
	return out;
}

function display(value: unknown) {
	if (value === null) return "null";
	if (value === undefined) return "";
	return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function valueClass(value: unknown) {
	if (typeof value === "number") return "text-chart-1";
	if (typeof value === "boolean" || value === null) return "text-chart-3";
	return "text-foreground";
}

function CopyValue({ value }: { value: string }) {
	const { t } = useTranslation();
	const { copied, copy } = useCopy();
	return (
		<Button type="button" variant="ghost" size="icon-xs" className="text-muted-foreground hover:text-foreground" aria-label={t("common.copy")} onClick={() => copy(value)}>
			{copied ? <CheckReadIcon className="text-success" /> : <CopyIcon />}
		</Button>
	);
}

/**
 * Key/value table for attributes, tags and contexts: monospace keys, typed
 * value colors, per-row copy and an optional row action. Searchable when long.
 */
export function AttributeTable({ rows, searchable = rows.length > 8, className }: {
	rows: AttributeRow[];
	searchable?: boolean;
	className?: string;
}) {
	const { t } = useTranslation();
	const [filter, setFilter] = useState("");
	const visible = useMemo(() => {
		const needle = filter.trim().toLowerCase();
		return needle ? rows.filter((row) => row.key.toLowerCase().includes(needle) || display(row.value).toLowerCase().includes(needle)) : rows;
	}, [rows, filter]);

	return (
		<div className={cn("space-y-2", className)}>
			{searchable && <SearchField className="h-8" label={t("json.search")} value={filter} onChange={setFilter} />}
			<dl className="divide-y divide-border/60 overflow-hidden rounded-md border font-mono text-xs">
				{visible.map((row) => {
					const text = display(row.value);
					return (
						<div key={row.key} className="group/attr grid grid-cols-[minmax(7rem,38%)_minmax(0,1fr)] items-start gap-3 px-3 py-1.5 hover:bg-accent/40">
							<dt className="truncate pt-0.5 text-muted-foreground" title={row.key}>{row.key}</dt>
							<dd className="flex min-w-0 items-start gap-1">
								<span className={cn("min-w-0 flex-1 pt-0.5 break-all whitespace-pre-wrap", valueClass(row.value))}>{text}</span>
								<span className="flex shrink-0 items-center opacity-0 transition-opacity group-hover/attr:opacity-100 focus-within:opacity-100">
									{row.action}
									<CopyValue value={text} />
								</span>
							</dd>
						</div>
					);
				})}
				{visible.length === 0 && <div className="px-3 py-3 font-sans text-muted-foreground">{t("common.noResults")}</div>}
			</dl>
		</div>
	);
}

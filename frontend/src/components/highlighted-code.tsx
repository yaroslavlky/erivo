import { useTranslation } from "react-i18next";
import { CopyButton } from "@/components/copy-button";
import { useHighlightedCode } from "@/shared/hooks/use-highlighted-code";
import { cn } from "@/shared/lib/utils";

export function HighlightedCode({ code, language, file, firstLine, activeLine }: {
	code: string;
	language: string;
	file?: string;
	firstLine?: number;
	activeLine?: number;
}) {
	const { t } = useTranslation();
	const tokens = useHighlightedCode(code, language);
	return (
		<div className="min-w-0 overflow-hidden rounded-lg border bg-background" data-highlighted={Boolean(tokens)}>
			<div className="flex items-center justify-between gap-3 border-b bg-muted/40 px-3 py-1.5">
				<code className="min-w-0 truncate text-xs text-muted-foreground" title={file}>{file || language || t("code.source")}</code>
				<CopyButton value={code} size="sm" />
			</div>
			<pre className="max-h-96 overflow-auto py-2 text-xs leading-6" tabIndex={0} aria-label={t("code.source")}>
				<code className="block min-w-max">
					{code.split("\n").map((line, index) => {
						const number = firstLine === undefined ? undefined : firstLine + index;
						const active = number !== undefined && number === activeLine;
						return <span key={index} data-active-line={active || undefined} className={cn("flex min-h-6 border-l-2 border-transparent pr-4", active && "border-chart-3 bg-chart-3/10")}>
							{number !== undefined && <span aria-hidden="true" className={cn("w-12 shrink-0 pr-3 text-right tabular-nums text-muted-foreground select-none", active && "font-bold text-chart-3")}>{number}</span>}
							<span className={number === undefined ? "pl-3" : ""}>
								{active && <span className="sr-only">{t("code.activeLine", { number })} </span>}
								{tokens?.[index]?.map((token, index) => <span key={index} style={{ color: token.color }}>{token.content}</span>) ?? line}
							</span>
						</span>;
					})}
				</code>
			</pre>
		</div>
	);
}

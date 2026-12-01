import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FilterIcon } from "@solar-icons/react/linear/filter";
import { CloseCircleIcon } from "@solar-icons/react/linear/close-circle";
import { MagnifierIcon } from "@solar-icons/react/linear/magnifier";
import { Button } from "@/shared/ui/button";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/shared/ui/combobox";
import { InputGroupAddon, InputGroupButton } from "@/shared/ui/input-group";
import { Kbd } from "@/shared/ui/kbd";
import { issueFilterValuesQuery, issueStatuses } from "@/entities/issue";
import type { PickerItem } from "@/components/option-picker";

const fields = ["is", "level", "assigned", "release", "platform", "has"] as const;
const levels = ["fatal", "error", "warning", "info", "debug"];
const tokenPattern = /(?:[^\s"'\\]|\\.|"(?:[^"\\]|\\.)*(?:"|$)|'[^']*(?:'|$))+/g;

type Range = { start: number; end: number };
type Suggestion = PickerItem & { kind: "field" | "value" | "recent" };

function quote(value: string) {
	return /[\s'"\\]/.test(value) ? '"' + value.replaceAll("\\", "\\\\").replaceAll('"', '\\"') + '"' : value;
}

function tokenAt(draft: string, caret: number) {
	const token = Array.from(draft.matchAll(tokenPattern)).find(({ 0: value, index }) =>
		caret >= index && caret <= index + value.length,
	);
	return token ? { start: token.index, end: token.index + token[0].length } : { start: caret, end: caret };
}

type IssueSearchProps = {
	org: string;
	projects: string[];
	query: string;
	onApply: (query: string) => void;
	invalid?: string;
	tags: string[];
	assignees: PickerItem[];
	releases: PickerItem[];
	platforms: PickerItem[];
};

export function IssueSearch(props: IssueSearchProps) {
	const [recent, setRecent] = useState<string[]>([]);
	return <IssueSearchForm key={props.query} {...props} recent={recent} onApply={(query) => {
		if (query) setRecent((current) => [query, ...current.filter((item) => item !== query)].slice(0, 5));
		props.onApply(query);
	}} />;
}

function IssueSearchForm({ org, projects, query, onApply, invalid, tags, assignees, releases, platforms, recent }: IssueSearchProps & { recent: string[] }) {
	const { t } = useTranslation();
	const input = useRef<HTMLInputElement>(null);
	const [draft, setDraft] = useState(query);
	const [open, setOpen] = useState(false);
	const [range, setRange] = useState<Range>({ start: query.length, end: query.length });
	const [prefix, setPrefix] = useState("");
	const [, negation = "", term = ""] = /^(!?)(.*)$/.exec(prefix) ?? [];
	const separator = term.indexOf(":");
	const field = separator < 0 ? "" : term.slice(0, separator);
	const needle = (separator < 0 ? term : term.slice(separator + 1)).replace(/^["']|["']$/g, "").toLocaleLowerCase();
	const tagKey = tags.includes(field) && !fields.some((key) => key === field) ? field : undefined;
	const values = useQuery({ ...issueFilterValuesQuery(org, projects, tagKey), enabled: open && Boolean(tagKey) });
	const options: Record<string, PickerItem[]> = {
		is: issueStatuses.map((value) => ({ value, label: t(`issues.status.${value}`) })),
		level: levels.map((value) => ({ value, label: value })),
		assigned: [{ value: "me", label: t("issues.assignedToMe") }, { value: "none", label: t("issues.unassigned") }, ...assignees],
		release: releases,
		platform: platforms,
		has: tags.map((value) => ({ value, label: value })),
	};
	const fieldItems: Suggestion[] = [
		...fields.map((value) => ({ value, label: t(`issues.fields.${value}`), kind: "field" as const })),
		...tags.filter((tag) => !fields.some((key) => key === tag)).map((value) => ({ value, label: value, kind: "field" as const })),
	];
	const choices: Suggestion[] = separator >= 0
		? (tagKey ? (values.data ?? []).map((value) => ({ value, label: value })) : Object.hasOwn(options, field) ? options[field] : [])
			.map((item) => ({ ...item, kind: "value" }))
		: fieldItems;
	const matches = choices.filter((item) => [item.value, item.label].some((text) => text.toLocaleLowerCase().includes(needle))).slice(0, 40);
	const suggestions = !prefix && !draft.trim()
		? [...recent.map((value) => ({ value, label: value, kind: "recent" as const })), ...matches]
		: matches;

	function updateCaret(value: string, caret: number) {
		const next = tokenAt(value, caret);
		setRange(next);
		setPrefix(value.slice(next.start, caret));
	}

	function position(value: string, start: number, end = start) {
		updateCaret(value, start);
		requestAnimationFrame(() => {
			if (!input.current) return;
			input.current.focus();
			input.current.setSelectionRange(start, end);
		});
	}

	function addField() {
		const value = draft.trimEnd();
		const next = value ? value + " " : "";
		setDraft(next);
		setOpen(true);
		position(next, next.length);
	}

	function select(item: Suggestion) {
		if (item.kind === "recent") {
			onApply(item.value);
			return;
		}
		const token = item.kind === "field" ? `${negation}${item.value}:` : `${negation}${field}:${quote(item.value)}`;
		const suffix = draft.slice(range.end);
		const gap = item.kind === "value" && !suffix.startsWith(" ") ? " " : "";
		const next = draft.slice(0, range.start) + token + gap + suffix;
		setDraft(next);
		setOpen(item.kind === "field");
		position(next, range.start + token.length + gap.length);
	}

	function submit(value: string) {
		setOpen(false);
		onApply(value.trim());
	}

	return (
		<div className="space-y-2">
			<form className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
				event.preventDefault();
				submit(draft);
			}}>
				<Combobox
					items={suggestions}
					filter={null}
					inputValue={draft}
					value={null}
					open={open}
					onOpenChange={setOpen}
					onInputValueChange={(value, details) => {
						if (details.reason !== "input-change") return;
						const caret = input.current?.selectionStart ?? value.length;
						updateCaret(value, caret);
						setDraft(value);
					}}
					onValueChange={(item, details) => {
						details.cancel();
						if (item) select(item);
					}}
				>
					<ComboboxInput
						ref={input}
						className="h-10 min-w-0 flex-1 basis-full font-mono sm:basis-52"
						showTrigger={false}
						aria-label={t("issues.search")}
						placeholder={t("issues.searchPlaceholder")}
						aria-invalid={Boolean(invalid)}
						aria-describedby={invalid ? "issue-search-error" : "issue-search-help"}
						maxLength={4000}
						onClick={(event) => {
							updateCaret(draft, event.currentTarget.selectionStart ?? draft.length);
							setOpen(true);
						}}
						onSelect={(event) => updateCaret(draft, event.currentTarget.selectionStart ?? draft.length)}
					>
						<InputGroupAddon><MagnifierIcon aria-hidden="true" /></InputGroupAddon>
						{draft && <InputGroupAddon align="inline-end">
							<InputGroupButton type="button" size="icon-xs" aria-label={t("common.clear")} onClick={() => { setDraft(""); submit(""); }}><CloseCircleIcon /></InputGroupButton>
						</InputGroupAddon>}
					</ComboboxInput>
					<ComboboxContent className="w-[min(24rem,var(--anchor-width),var(--available-width))] min-w-0">
						<div className="flex items-center justify-between gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
							<span>{separator >= 0 ? t("issues.filterValue") : t("issues.filterFields")}</span>
							{field ? <code>{negation}{field}:</code> : <Kbd aria-hidden="true">↑ ↓</Kbd>}
						</div>
						<ComboboxEmpty className="px-3">{tagKey && values.isPending ? t("common.loading") : t("issues.enterToSearch")}</ComboboxEmpty>
						<ComboboxList>
							{(item: Suggestion) => <ComboboxItem key={`${item.kind}:${item.value}`} value={item}>
								{item.kind === "recent" && <MagnifierIcon className="text-muted-foreground" />}
								<span className="min-w-0 flex-1 truncate">{item.label}</span>
								{(item.kind === "field" || (item.kind === "value" && item.value !== item.label)) && <code className="truncate text-xs text-muted-foreground">{item.value}{item.kind === "field" && ":"}</code>}
							</ComboboxItem>}
						</ComboboxList>
					</ComboboxContent>
				</Combobox>
				<Button variant="outline" type="button" onClick={addField}><FilterIcon />{t("issues.addFilter")}</Button>
				<Button type="submit" className="ml-auto sm:ml-0">{t("common.search")}</Button>
			</form>
			{invalid ? <p id="issue-search-error" role="alert" className="text-xs text-destructive">{t("issues.invalidSearch")} {invalid}</p>
				: <p id="issue-search-help" className="sr-only">{t("issues.searchHelp")}</p>}
			<div className="flex flex-wrap gap-1.5 empty:hidden">
				{Array.from(query.matchAll(tokenPattern)).filter(([token]) => token.includes(":")).map(({ 0: token, index }) => {
					const colon = token.indexOf(":") + 1;
					return <div key={index} className="flex items-center rounded-md border bg-background">
						<Button variant="ghost" size="xs" type="button" title={t("issues.editFilter")} onClick={() => {
							setDraft(query);
							setOpen(true);
							position(query, index + colon, index + token.length);
						}}>
							<code className="text-muted-foreground">{token.slice(0, colon)}</code><code>{token.slice(colon)}</code>
						</Button>
						<Button variant="ghost" size="icon-xs" type="button" aria-label={`${t("common.clear")} ${token}`} onClick={() => submit(query.slice(0, index) + query.slice(index + token.length))}><CloseCircleIcon /></Button>
					</div>;
				})}
			</div>
		</div>
	);
}

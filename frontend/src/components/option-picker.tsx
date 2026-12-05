import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AltArrowDownIcon } from "@solar-icons/react/linear/alt-arrow-down";
import { CheckReadIcon } from "@solar-icons/react/linear/check-read";
import { Button } from "@/shared/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/shared/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";

export type PickerItem = { value: string; label: string; icon?: ReactNode };

export function OptionPicker({ label, placeholder, items, values, onChange, multiple, disabled, id, allowClear = true }: {
	label: string;
	placeholder: string;
	items: PickerItem[];
	values: string[];
	onChange: (values: string[]) => void;
	multiple?: boolean;
	disabled?: boolean;
	id?: string;
	allowClear?: boolean;
}) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const selected = items.find((item) => item.value === values[0]);
	const first = selected?.label ?? values[0];
	const display = values.length > 1 ? `${first} +${values.length - 1}` : first || placeholder;

	function choose(value: string) {
		if (multiple) {
			onChange(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
		} else {
			onChange([value]);
			setOpen(false);
		}
	}

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button id={id} variant="outline" className="min-w-0 justify-between gap-3" disabled={disabled} aria-label={`${label}: ${display}`}>
					<span className="flex min-w-0 items-center gap-2">
						{selected?.icon}
						<span className="truncate">{display}</span>
					</span>
					<AltArrowDownIcon className="size-3.5 text-muted-foreground" />
				</Button>
			</PopoverTrigger>
			<PopoverContent className="w-64 p-0" align="start">
				<Command label={label}>
					<CommandInput placeholder={label} />
					<CommandList>
						<CommandEmpty>{t("common.noResults")}</CommandEmpty>
						{allowClear && (
							<CommandItem value={placeholder} onSelect={() => { onChange([]); setOpen(false); }}>
								{placeholder}
							</CommandItem>
						)}
						{items.map((item) => (
							<CommandItem key={item.value} value={`${item.label} ${item.value}`} onSelect={() => choose(item.value)}>
								{item.icon}
								<span className="min-w-0 flex-1 truncate">{item.label}</span>
								{values.includes(item.value) && <CheckReadIcon aria-label={t("common.selectedOption")} />}
							</CommandItem>
						))}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}

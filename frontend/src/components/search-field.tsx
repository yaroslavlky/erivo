import type { ComponentProps } from "react";
import { MagnifierIcon } from "@solar-icons/react/linear/magnifier";
import { CloseCircleIcon } from "@solar-icons/react/linear/close-circle";
import { useTranslation } from "react-i18next";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/shared/ui/input-group";

export function SearchField({
	label,
	value,
	onChange,
	onClear,
	className,
	...props
}: Omit<ComponentProps<typeof InputGroupInput>, "value" | "onChange" | "className"> & {
	label: string;
	value: string;
	onChange: (value: string) => void;
	onClear?: () => void;
	className?: string;
}) {
	const { t } = useTranslation();
	return (
		<InputGroup className={className}>
			<InputGroupAddon><MagnifierIcon aria-hidden="true" /></InputGroupAddon>
			<InputGroupInput
				aria-label={label}
				placeholder={label}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				{...props}
			/>
			{value && (
				<InputGroupAddon align="inline-end">
					<InputGroupButton size="icon-xs" aria-label={t("common.clear")} onClick={() => onClear ? onClear() : onChange("")}>
						<CloseCircleIcon />
					</InputGroupButton>
				</InputGroupAddon>
			)}
		</InputGroup>
	);
}

import { useTranslation } from "react-i18next";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";

export function PeriodSelect<T extends string>({
	value,
	options,
	onValueChange,
}: {
	value: T;
	options: readonly T[];
	onValueChange: (value: T) => void;
}) {
	const { t } = useTranslation();

	return (
		<Select value={value} onValueChange={(next) => onValueChange(next as T)}>
			<SelectTrigger aria-label={t("common.period")} className="w-auto min-w-28">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{options.map((option) => (
					<SelectItem key={option} value={option}>
						{t(`periods.${String(option)}`)}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

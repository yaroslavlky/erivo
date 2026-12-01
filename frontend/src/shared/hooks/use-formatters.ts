import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
	formatDateTime,
	formatDuration,
	formatNumber,
	formatPercent,
	formatRelativeTime,
} from "@/shared/lib/format";

export function useFormatters() {
	const { i18n } = useTranslation();
	const locale = i18n.language;

	return useMemo(
		() => ({
			number: (value: number) => formatNumber(value, locale),
			percent: (value: number) => formatPercent(value, locale),
			dateTime: (value: string) => formatDateTime(value, locale),
			relative: (value: string) => formatRelativeTime(value, locale),
			duration: (value: number | null | undefined) => formatDuration(value, locale),
		}),
		[locale]
	);
}

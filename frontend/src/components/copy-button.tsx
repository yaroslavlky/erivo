import { useCopy } from "@siberiacancode/reactuse";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";

export function CopyButton({ value, size = "sm" }: { value: string; size?: "sm" | "default" }) {
	const { t } = useTranslation();
	const { copied, copy } = useCopy();

	return (
		<Button type="button" variant="outline" size={size} onClick={() => copy(value)}>
			{copied ? t("common.copied") : t("common.copy")}
		</Button>
	);
}

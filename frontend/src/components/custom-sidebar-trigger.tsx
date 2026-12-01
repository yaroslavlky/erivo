import { useTranslation } from "react-i18next";
import { Kbd, KbdGroup } from "@/shared/ui/kbd";
import { SidebarTrigger } from "@/shared/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

export function CustomSidebarTrigger() {
	const { t } = useTranslation();

	return (
		<Tooltip delayDuration={1000}>
			<TooltipTrigger asChild>
				<SidebarTrigger aria-label={t("nav.toggleSidebar")} />
			</TooltipTrigger>
			<TooltipContent className="px-2 py-1" side="right">
				{t("nav.toggleSidebar")}{" "}
				<KbdGroup>
					<Kbd>⌘</Kbd>
					<Kbd>b</Kbd>
				</KbdGroup>
			</TooltipContent>
		</Tooltip>
	);
}

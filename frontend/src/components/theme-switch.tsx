import { MoonIcon } from "@solar-icons/react/linear/moon";
import { SunIcon } from "@solar-icons/react/linear/sun";
import { useTheme } from "next-themes";
import { useTranslation } from "react-i18next";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

export function ThemeSwitch({ className }: { className?: string }) {
	const { resolvedTheme, setTheme } = useTheme();
	const { t } = useTranslation();
	const dark = resolvedTheme !== "light";
	const label = t(dark ? "nav.themeLight" : "nav.themeDark");

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button variant="ghost" size="icon-sm" aria-label={label} onClick={() => setTheme(dark ? "light" : "dark")} className={cn("text-muted-foreground hover:text-foreground", className)}>
					{dark ? <SunIcon /> : <MoonIcon />}
				</Button>
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

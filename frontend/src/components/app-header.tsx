import { AccountMenu } from "@/blocks/account-menu";
import { OrgSwitcher } from "@/blocks/org-switcher";
import { AppBreadcrumbs } from "@/components/app-breadcrumbs";
import { CustomSidebarTrigger } from "@/components/custom-sidebar-trigger";
import { useNavGroups } from "@/components/app-shared";
import { useTranslation } from "react-i18next";
import { Separator } from "@/shared/ui/separator";

export function AppHeader({ org, pathname }: { org?: string; pathname?: string }) {
	const navGroups = useNavGroups(org);
	const { t } = useTranslation();
	const projectMatch = pathname?.match(/^\/o\/[^/]+\/p\/([^/]+)(?:\/([^/]+))?/);
	const nav = navGroups.flatMap((group) => group.items);
	const active = nav.find((item) => item.path && (item.path === pathname || (item.path !== "/" && pathname?.startsWith(item.path + "/"))));
	const project = projectMatch?.[1];
	const section = projectMatch?.[2];
	const projectSections: Record<string, string> = { "debug-files": "debugFiles", traces: "transactions" };
	const crumbs = project && org ? [
		{ title: t("nav.projects"), path: `/o/${org}/projects` },
		{ title: project, path: section ? `/o/${org}/p/${project}` : undefined },
		...(section ? [{ title: t(`projects.tabs.${projectSections[section] ?? section}`) }] : []),
	] : active ? [{ title: active.title, icon: active.icon, path: pathname === active.path ? undefined : active.path }] : [];

	return (
		<header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background/95 px-4 backdrop-blur sm:px-6 lg:px-8">
			<div className="flex min-w-0 items-center gap-3">
				<CustomSidebarTrigger />
				<Separator className="mr-1 h-4 data-[orientation=vertical]:self-center" orientation="vertical" />
				<OrgSwitcher org={org} pathname={pathname} />
				<AppBreadcrumbs pages={crumbs} />
			</div>
			<AccountMenu />
		</header>
	);
}

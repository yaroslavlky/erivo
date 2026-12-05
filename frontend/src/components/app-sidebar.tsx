import { Fragment } from "react";
import { Link } from "react-router";
import { OrgSwitcher } from "@/blocks/org-switcher";
import { Logo } from "@/components/logo";
import { NavGroup } from "@/components/nav-group";
import type { SidebarNavGroup } from "@/components/app-shared";
import {
	Sidebar,
	SidebarContent,
	SidebarHeader,
	SidebarSeparator,
} from "@/shared/ui/sidebar";

export function AppSidebar({ org, pathname, navGroups }: { org?: string; pathname?: string; navGroups: SidebarNavGroup[] }) {
	return (
		<Sidebar collapsible="icon" variant="sidebar">
			<SidebarHeader className="gap-1 p-2">
				<Link to={org ? `/o/${org}/overview` : "/"} className="flex h-9 items-center px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
					<Logo className="h-[18px] w-auto group-data-[collapsible=icon]:hidden" />
					<img src="/brand/erivo-icon-white.svg" width={26} height={26} alt="Erivo" className="hidden invert group-data-[collapsible=icon]:block dark:invert-0" />
				</Link>
				{org && <OrgSwitcher org={org} pathname={pathname} />}
			</SidebarHeader>
			<SidebarContent className="gap-0 pb-4">
				{navGroups.map((group, index) => (
					<Fragment key={group.label || index}>
						{index > 0 && <SidebarSeparator className="mx-4 my-1 hidden group-data-[collapsible=icon]:block" />}
						<NavGroup {...group} pathname={pathname} />
					</Fragment>
				))}
			</SidebarContent>
		</Sidebar>
	);
}

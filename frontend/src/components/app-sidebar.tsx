import { Link } from "react-router";
import { Logo } from "@/components/logo";
import { NavGroup } from "@/components/nav-group";
import { cn } from "@/shared/lib/utils";
import { useNavGroups } from "@/components/app-shared";
import {
	Sidebar,
	SidebarContent,
	SidebarHeader,
} from "@/shared/ui/sidebar";

export function AppSidebar({ org, pathname }: { org?: string; pathname?: string }) {
	const navGroups = useNavGroups(org, pathname);

	return (
		<Sidebar collapsible="icon" variant="sidebar">
			<SidebarHeader className="h-14 justify-center border-b">
				<Link to={org ? `/o/${org}/overview` : "/"} className={cn("mx-2 inline-flex w-fit items-center", "group-data-[collapsible=icon]:mx-0")}>
					<Logo className="h-5 w-auto group-data-[collapsible=icon]:hidden" />
					<img src="/brand/erivo-icon-white.svg" width={24} height={24} alt="Erivo" className="hidden group-data-[collapsible=icon]:block" />
				</Link>
			</SidebarHeader>
			<SidebarContent>
				{navGroups.map((group) => (
					<NavGroup key={group.label} {...group} pathname={pathname} />
				))}
			</SidebarContent>
		</Sidebar>
	);
}

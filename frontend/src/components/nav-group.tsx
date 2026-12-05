import { Link } from "react-router";
import { isNavItemActive, type SidebarNavGroup } from "@/components/app-shared";
import {
	SidebarGroup,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	useSidebar,
} from "@/shared/ui/sidebar";

export function NavGroup({
	label,
	items,
	pathname,
}: SidebarNavGroup & { pathname?: string }) {
	const { isMobile, setOpenMobile } = useSidebar();
	const closeMobile = () => { if (isMobile) setOpenMobile(false); };
	return (
		<SidebarGroup className="py-1">
			{label && <SidebarGroupLabel className="h-7 text-[11px] font-medium tracking-wide text-sidebar-foreground/55 uppercase">{label}</SidebarGroupLabel>}
			<SidebarMenu className="gap-px">
				{items.map((item) => {
					const active = isNavItemActive(item, pathname);
					return (
						<SidebarMenuItem key={item.title}>
							<SidebarMenuButton
								asChild
								isActive={active}
								tooltip={item.title}
								className="relative h-8 gap-2.5 text-[13px] text-sidebar-foreground data-active:font-medium data-active:text-sidebar-accent-foreground [&_svg]:text-sidebar-foreground/70 data-active:[&_svg]:text-primary"
							>
								<Link to={item.path ?? "/"} onClick={closeMobile} aria-label={item.title} aria-current={active ? "page" : undefined}>
									{item.icon}
									<span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
								</Link>
							</SidebarMenuButton>
						</SidebarMenuItem>
					);
				})}
			</SidebarMenu>
		</SidebarGroup>
	);
}

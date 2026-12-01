import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	SidebarGroup,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSub,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
} from "@/shared/ui/sidebar";
import type { SidebarNavGroup } from "@/components/app-shared";
import { AltArrowRightIcon } from "@solar-icons/react/linear/alt-arrow-right";
import { useSidebar } from "@/shared/ui/sidebar";
import { Link } from "react-router";

export function NavGroup({
	label,
	items,
	pathname,
}: SidebarNavGroup & { pathname?: string }) {
	const { isMobile, setOpenMobile } = useSidebar();
	const active = (path?: string, end?: boolean) => path === pathname || Boolean(!end && path && path !== "/" && pathname?.startsWith(path + "/"));
	const closeMobile = () => { if (isMobile) setOpenMobile(false); };
	return (
		<SidebarGroup>
			{label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
			<SidebarMenu>
				{items.map((item) => (
					<Collapsible
						asChild
						className="group/collapsible"
						defaultOpen={
							item.path === pathname ||
							item.subItems?.some((subItem) => subItem.path === pathname)
						}
						key={item.title}
					>
						<SidebarMenuItem>
							{item.subItems?.length ? (
								<>
									<CollapsibleTrigger asChild>
										<SidebarMenuButton isActive={active(item.path, item.end)} tooltip={item.title}>
											{item.icon}
											<span>{item.title}</span>
											<AltArrowRightIcon className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
										</SidebarMenuButton>
									</CollapsibleTrigger>
									<CollapsibleContent>
										<SidebarMenuSub>
											{item.subItems?.map((subItem) => (
												<SidebarMenuSubItem key={subItem.title}>
													<SidebarMenuSubButton
														asChild
														isActive={active(subItem.path, subItem.end)}
													>
														<Link to={subItem.path ?? "/"} onClick={closeMobile}>
															{subItem.icon}
															<span>{subItem.title}</span>
														</Link>
													</SidebarMenuSubButton>
												</SidebarMenuSubItem>
											))}
										</SidebarMenuSub>
									</CollapsibleContent>
								</>
							) : (
								<SidebarMenuButton asChild isActive={active(item.path, item.end)} tooltip={item.title}>
									<Link to={item.path ?? "/"} onClick={closeMobile}>
										{item.icon}
										<span>{item.title}</span>
									</Link>
								</SidebarMenuButton>
							)}
						</SidebarMenuItem>
					</Collapsible>
				))}
			</SidebarMenu>
		</SidebarGroup>
	);
}

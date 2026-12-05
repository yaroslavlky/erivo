import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { AddCircleIcon } from "@solar-icons/react/linear/add-circle";
import { AltArrowDownIcon } from "@solar-icons/react/linear/alt-arrow-down";
import { CheckReadIcon } from "@solar-icons/react/linear/check-read";
import { WidgetIcon } from "@solar-icons/react/linear/widget";
import { organizationsQuery } from "@/entities/organization";
import { CreateOrganizationDialog } from "@/blocks/create-organization-dialog";
import { EntityAvatar } from "@/components/entity-avatar";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/shared/ui/sidebar";

const rootSections = new Set(["overview", "issues", "live", "dashboards", "projects", "logs", "releases", "monitors", "stats", "members", "settings"]);

export function OrgSwitcher({ org, pathname }: { org?: string; pathname?: string }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { setOpenMobile } = useSidebar();
	const [createOpen, setCreateOpen] = useState(false);
	const { data: organizations = [] } = useQuery(organizationsQuery());
	const current = organizations.find((item) => item.slug === org);
	const name = current?.name ?? org ?? t("orgs.select");

	function open(slug: string) {
		const section = pathname?.split("/")[3] ?? "";
		setOpenMobile(false);
		navigate(`/o/${slug}/${rootSections.has(section) ? section : section === "p" ? "projects" : "overview"}`);
	}

	return (
		<SidebarMenu>
			<SidebarMenuItem>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<SidebarMenuButton size="lg" aria-label={`${t("orgs.select")}: ${name}`} className="h-10 gap-2.5 px-2 data-[state=open]:bg-sidebar-accent" tooltip={name}>
							<EntityAvatar name={name} seed={org} />
							<span className="min-w-0 flex-1 truncate text-[13px] font-medium text-sidebar-accent-foreground group-data-[collapsible=icon]:hidden">{name}</span>
							<AltArrowDownIcon className="ml-auto size-3.5! text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden" />
						</SidebarMenuButton>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-60">
						<DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("orgs.title")}</DropdownMenuLabel>
						<DropdownMenuGroup>
							{organizations.map((item) => (
								<DropdownMenuItem key={item.slug} onSelect={() => open(item.slug)} className="gap-2.5">
									<EntityAvatar name={item.name} seed={item.slug} size="sm" />
									<span className="min-w-0 flex-1 truncate">{item.name}</span>
									{item.slug === org && <CheckReadIcon className="text-primary" />}
								</DropdownMenuItem>
							))}
						</DropdownMenuGroup>
						<DropdownMenuSeparator />
						<DropdownMenuItem onSelect={() => { setOpenMobile(false); navigate("/"); }} className="gap-2.5"><WidgetIcon />{t("orgs.all")}</DropdownMenuItem>
						<DropdownMenuItem onSelect={() => setCreateOpen(true)} className="gap-2.5"><AddCircleIcon />{t("orgs.create")}</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</SidebarMenuItem>
			<CreateOrganizationDialog open={createOpen} onOpenChange={setCreateOpen} />
		</SidebarMenu>
	);
}

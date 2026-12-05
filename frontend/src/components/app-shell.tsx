import type { CSSProperties, ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import type { SidebarNavGroup } from "@/components/app-shared";
import { cn } from "@/shared/lib/utils";
import { SidebarInset, SidebarProvider } from "@/shared/ui/sidebar";

/**
 * `layout="explorer"` gives the page the whole content area below the header
 * (no gutters, no max width). Wide pages retain their gutters while allowing
 * their tables to reach the edges of the content area.
 */
export function AppShell({
	org,
	pathname,
	navGroups,
	header,
	layout = "page",
	children,
}: {
	org?: string;
	pathname?: string;
	navGroups: SidebarNavGroup[];
	header: ReactNode;
	layout?: "page" | "wide" | "explorer";
	children: ReactNode;
}) {
	return (
		<SidebarProvider style={{ "--sidebar-width": "15rem" } as CSSProperties}>
			<AppSidebar org={org} pathname={pathname} navGroups={navGroups} />
			<SidebarInset className={cn("min-w-0 bg-background", layout === "explorer" && "h-svh overflow-clip")}>
				{header}
				<div
					data-layout={layout}
					className={cn(
						"flex w-full min-w-0 flex-1 flex-col",
						layout !== "explorer" && "gap-5 px-(--gutter) pt-5 pb-10",
						layout === "page" && "mx-auto max-w-[110rem]",
						layout === "explorer" && "min-h-0 overflow-clip",
					)}
				>
					{children}
				</div>
			</SidebarInset>
		</SidebarProvider>
	);
}

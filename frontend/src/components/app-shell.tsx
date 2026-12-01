import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/shared/ui/sidebar";

export function AppShell({
	org,
	pathname,
	children,
}: {
	org?: string;
	pathname?: string;
	children: ReactNode;
}) {
	return (
		<SidebarProvider>
			<AppSidebar org={org} pathname={pathname} />
			<SidebarInset className="min-w-0 bg-background">
				<AppHeader org={org} pathname={pathname} />
				<div className="mx-auto flex w-full max-w-[96rem] min-w-0 flex-1 flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</div>
			</SidebarInset>
		</SidebarProvider>
	);
}

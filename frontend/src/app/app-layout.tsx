import { useEffect } from "react";
import { useMatch, useLocation, Outlet } from "react-router";
import { AppShell } from "@/components/app-shell";

export function AppLayout() {
	const { pathname } = useLocation();
	const match = useMatch("/o/:org/*");
	const org = match?.params.org;
	useEffect(() => { if (org) localStorage.setItem("erivo.recentOrg", org); }, [org]);

	return (
		<AppShell org={org} pathname={pathname}>
			<Outlet />
		</AppShell>
	);
}

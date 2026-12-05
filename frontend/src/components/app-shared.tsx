import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BugIcon } from "@solar-icons/react/linear/bug";
import { ChartIcon } from "@solar-icons/react/linear/chart";
import { DocumentTextIcon } from "@solar-icons/react/linear/document-text";
import { FolderIcon } from "@solar-icons/react/linear/folder";
import { Home2Icon } from "@solar-icons/react/linear/home-2";
import { PulseIcon } from "@solar-icons/react/linear/pulse";
import { RocketIcon } from "@solar-icons/react/linear/rocket";
import { SettingsIcon } from "@solar-icons/react/linear/settings";
import { UserCircleIcon } from "@solar-icons/react/linear/user-circle";
import { UsersGroupRoundedIcon } from "@solar-icons/react/linear/users-group-rounded";
import { BellIcon } from "@solar-icons/react/linear/bell";
import { VideoLibraryIcon } from "@solar-icons/react/linear/video-library";
import { WidgetIcon } from "@solar-icons/react/linear/widget";
import { StopwatchIcon } from "@solar-icons/react/linear/stopwatch";
import { GraphUpIcon } from "@solar-icons/react/linear/graph-up";
import { FireIcon } from "@solar-icons/react/linear/fire";
import { ClockCircleIcon } from "@solar-icons/react/linear/clock-circle";
import { HeartPulseIcon } from "@solar-icons/react/linear/heart-pulse";
import { CodeScanIcon } from "@solar-icons/react/linear/code-scan";

export type SidebarNavItem = {
	title: string;
	path?: string;
	end?: boolean;
	icon?: ReactNode;
	/** Overrides prefix matching, e.g. for project-scoped sections reachable from any project. */
	isActive?: (pathname: string) => boolean;
	subItems?: SidebarNavItem[];
};

export type SidebarNavGroup = {
	label: string;
	items: SidebarNavItem[];
};

/** Strips the query and checks whether `pathname` is inside the item route. */
export function isNavItemActive(item: SidebarNavItem, pathname?: string) {
	if (!pathname) return false;
	if (item.isActive) return item.isActive(pathname);
	const path = item.path?.split("?")[0];
	if (!path) return false;
	return path === pathname || Boolean(!item.end && path !== "/" && pathname.startsWith(path + "/"));
}

/**
 * Navigation stays the same everywhere inside an organization. The project is
 * a context, not a separate menu: project-scoped sections open for the active
 * project and the breadcrumb switches it.
 */
export function useNavGroups(org?: string, project?: string): SidebarNavGroup[] {
	const { t } = useTranslation();

	if (!org) {
		return [
			{
				label: t("nav.workspace"),
				items: [
					{ title: t("nav.organizations"), path: "/", icon: <FolderIcon />, end: true },
					{ title: t("nav.account"), path: "/account", icon: <UserCircleIcon /> },
				],
			},
		];
	}
	const base = `/o/${org}`;
	const scoped = (title: string, segment: string, icon: ReactNode, also: string[] = []): SidebarNavItem => ({
		title,
		icon,
		path: project ? `${base}/p/${project}/${segment}` : `${base}/projects`,
		isActive: (pathname) => [segment, ...also].some((part) => new RegExp(`^${base}/p/[^/]+/${part}(/|$)`).test(pathname)),
	});

	return [
		{
			label: "",
			items: [
				{ title: t("nav.overview"), path: `${base}/overview`, icon: <Home2Icon /> },
				{ title: t("nav.issues"), path: `${base}/issues`, icon: <BugIcon /> },
				{ title: t("nav.dashboards"), path: `${base}/dashboards`, icon: <WidgetIcon /> },
				{ title: t("nav.live"), path: `${base}/live`, icon: <PulseIcon /> },
			],
		},
		{
			label: t("nav.groups.explore"),
			items: [
				scoped(t("nav.performance"), "transactions", <StopwatchIcon />, ["traces"]),
				{ title: t("nav.logs"), path: `${base}/logs`, icon: <DocumentTextIcon /> },
				scoped(t("nav.metrics"), "metrics", <GraphUpIcon />),
				scoped(t("nav.profiles"), "profiles", <FireIcon />),
				scoped(t("nav.replays"), "replays", <VideoLibraryIcon />),
			],
		},
		{
			label: t("nav.groups.monitoring"),
			items: [
				{ title: t("nav.releases"), path: `${base}/releases`, icon: <RocketIcon /> },
				{ title: t("nav.crons"), path: `${base}/monitors`, icon: <ClockCircleIcon /> },
				scoped(t("nav.uptime"), "uptime", <HeartPulseIcon />),
				scoped(t("nav.alerts"), "alerts", <BellIcon />),
			],
		},
		{
			label: t("nav.groups.organization"),
			items: [
				{
					title: t("nav.projects"),
					path: `${base}/projects`,
					icon: <FolderIcon />,
					isActive: (pathname) => pathname === `${base}/projects` || new RegExp(`^${base}/p/[^/]+/?$`).test(pathname),
				},
				scoped(t("nav.projectSettings"), "settings", <CodeScanIcon />, ["keys", "ownership", "debug-files"]),
				{ title: t("nav.stats"), path: `${base}/stats`, icon: <ChartIcon /> },
				{ title: t("nav.members"), path: `${base}/members`, icon: <UsersGroupRoundedIcon /> },
				{ title: t("nav.settings"), path: `${base}/settings`, icon: <SettingsIcon /> },
			],
		},
	];
}

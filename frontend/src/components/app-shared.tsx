import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BugIcon } from "@solar-icons/react/linear/bug";
import { ChartIcon } from "@solar-icons/react/linear/chart";
import { DocumentTextIcon } from "@solar-icons/react/linear/document-text";
import { FolderIcon } from "@solar-icons/react/linear/folder";
import { HomeIcon } from "@solar-icons/react/linear/home";
import { MonitorIcon } from "@solar-icons/react/linear/monitor";
import { PulseIcon } from "@solar-icons/react/linear/pulse";
import { RocketIcon } from "@solar-icons/react/linear/rocket";
import { SettingsIcon } from "@solar-icons/react/linear/settings";
import { UserCircleIcon } from "@solar-icons/react/linear/user-circle";
import { UsersGroupRoundedIcon } from "@solar-icons/react/linear/users-group-rounded";
import { KeyIcon } from "@solar-icons/react/linear/key";
import { ShieldUserIcon } from "@solar-icons/react/linear/shield-user";
import { BellIcon } from "@solar-icons/react/linear/bell";
import { VideoLibraryIcon } from "@solar-icons/react/linear/video-library";
import { WidgetIcon } from "@solar-icons/react/linear/widget";

export type SidebarNavItem = {
	title: string;
	path?: string;
	end?: boolean;
	icon?: ReactNode;
	subItems?: SidebarNavItem[];
};

export type SidebarNavGroup = {
	label: string;
	items: SidebarNavItem[];
};

export function useNavGroups(org?: string, pathname?: string): SidebarNavGroup[] {
	const { t } = useTranslation();

	if (!org) {
		return [
			{
				label: t("nav.workspace"),
				items: [
					{ title: t("nav.organizations"), path: "/", icon: <FolderIcon /> },
					{ title: t("nav.account"), path: "/account", icon: <UserCircleIcon /> },
				],
			},
		];
	}
	const base = `/o/${org}`;
	const projectSlug = pathname?.startsWith(`${base}/p/`) ? pathname.split("/")[4] : undefined;
	const project = projectSlug ? `${base}/p/${projectSlug}` : null;
	if (project) {
		const item = (key: string, segment: string, icon: ReactNode): SidebarNavItem => ({
			title: t(`projects.tabs.${key}`), path: `${project}${segment}`, icon, end: segment === "",
		});
		return [
			{ label: t("nav.workspace"), items: [
				{ title: t("nav.overview"), path: `${base}/overview`, icon: <HomeIcon /> },
				{ title: t("nav.projects"), path: `${base}/projects`, icon: <FolderIcon /> },
				{ title: t("nav.issues"), path: `${base}/issues?project=${projectSlug}`, icon: <BugIcon /> },
				{ title: t("nav.logs"), path: `${base}/logs?project=${projectSlug}`, icon: <DocumentTextIcon /> },
			] },
			{ label: t("nav.groups.projectExplore"), items: [
				item("overview", "", <HomeIcon />),
				item("transactions", "/transactions", <PulseIcon />),
				item("metrics", "/metrics", <ChartIcon />),
				item("replays", "/replays", <VideoLibraryIcon />),
				item("profiles", "/profiles", <ChartIcon />),
				item("uptime", "/uptime", <MonitorIcon />),
			] },
			{ label: t("nav.groups.projectSettings"), items: [
				item("alerts", "/alerts", <BellIcon />),
				item("keys", "/keys", <KeyIcon />),
				item("ownership", "/ownership", <ShieldUserIcon />),
				item("debugFiles", "/debug-files", <FolderIcon />),
				item("settings", "/settings", <SettingsIcon />),
			] },
		];
	}

	return [
		{
			label: t("nav.groups.overview"),
			items: [
				{ title: t("nav.overview"), path: `${base}/overview`, icon: <HomeIcon /> },
				{ title: t("nav.dashboards"), path: `${base}/dashboards`, icon: <WidgetIcon /> },
				{ title: t("nav.live"), path: `${base}/live`, icon: <PulseIcon /> },
			],
		},
		{
			label: t("nav.groups.errors"),
			items: [
				{ title: t("nav.issues"), path: `${base}/issues`, icon: <BugIcon /> },
				{ title: t("nav.releases"), path: `${base}/releases`, icon: <RocketIcon /> },
			],
		},
		{
			label: t("nav.groups.telemetry"),
			items: [
				{ title: t("nav.logs"), path: `${base}/logs`, icon: <DocumentTextIcon /> },
				{ title: t("nav.stats"), path: `${base}/stats`, icon: <ChartIcon /> },
				{ title: t("nav.monitors"), path: `${base}/monitors`, icon: <MonitorIcon /> },
			],
		},
		{
			label: t("nav.groups.projects"),
			items: [{ title: t("nav.projects"), path: `${base}/projects`, icon: <FolderIcon /> }],
		},
		{
			label: t("nav.groups.team"),
			items: [
				{
					title: t("nav.members"),
					path: `${base}/members`,
					icon: <UsersGroupRoundedIcon />,
				},
				{ title: t("nav.settings"), path: `${base}/settings`, icon: <SettingsIcon /> },
			],
		},
	];
}

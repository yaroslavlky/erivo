import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { projectsQuery } from "@/entities/project";

const storageKey = (org: string) => `erivo.recentProject.${org}`;

export function rememberProject(org: string, slug: string) {
	try {
		localStorage.setItem(storageKey(org), slug);
	} catch {
		// Storage can be unavailable in private mode; the choice then lives in the URL only.
	}
}

function recentProject(org: string) {
	try {
		return localStorage.getItem(storageKey(org)) ?? undefined;
	} catch {
		return undefined;
	}
}

/**
 * The project the user is working in: taken from the route, then from the
 * `project` filter, then from the last visited project, then the first one.
 * Project-scoped sections (performance, replays, settings) open for it.
 */
export type ActiveProject = { slug: string; name: string };

export function useActiveProject(org: string | undefined, pathname: string, search: string): {
	project?: ActiveProject;
	inProject: boolean;
} {
	const { data: projects = [] } = useQuery({ ...projectsQuery(org ?? ""), enabled: Boolean(org) });
	const fromPath = org ? pathname.match(new RegExp(`^/o/${org}/p/([^/]+)`))?.[1] : undefined;
	const fromFilter = new URLSearchParams(search).get("project") ?? undefined;
	const explicit = fromPath ?? fromFilter;

	useEffect(() => {
		if (org && explicit) rememberProject(org, explicit);
	}, [org, explicit]);

	if (!org) return { inProject: false };
	const slug = explicit ?? recentProject(org);
	const found = projects.find((item) => item.slug === slug) ?? (explicit ? undefined : projects[0]);
	const project = found ? { slug: found.slug, name: found.name } : slug ? { slug, name: slug } : undefined;
	return { project, inProject: Boolean(fromPath) };
}

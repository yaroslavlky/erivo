import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/shared/ui/breadcrumb";

type Crumb = { title: string; icon?: ReactNode; path?: string };

export function AppBreadcrumbs({ pages }: { pages: Crumb[] }) {
	if (!pages.length) return null;
	return (
		<Breadcrumb className="hidden min-w-0 sm:block">
			<BreadcrumbList className="flex-nowrap">
				{pages.map(({ title, icon, path }, index) => (
					<Fragment key={index}>
						<BreadcrumbSeparator />
						<BreadcrumbItem className="min-w-0">
							{path ? <BreadcrumbLink asChild><Link className="flex min-w-0 items-center gap-1.5 [&>svg]:size-3.5" to={path}>{icon}<span className="truncate">{title}</span></Link></BreadcrumbLink>
								: <BreadcrumbPage className="flex items-center gap-1.5 [&>svg]:size-3.5">{icon}<span className="truncate">{title}</span></BreadcrumbPage>}
						</BreadcrumbItem>
					</Fragment>
				))}
			</BreadcrumbList>
		</Breadcrumb>
	);
}

import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Outlet, useParams } from "react-router";
import { projectQuery } from "@/entities/project";
import { ErrorAlert } from "@/components/error-alert";
import { Skeleton } from "@/shared/ui/skeleton";
import { Button } from "@/shared/ui/button";

export function ProjectLayout() {
	const { org = "", project = "" } = useParams();
	const { t } = useTranslation();
	const query = useQuery(projectQuery(org, project));

	if (query.isPending) return <Skeleton className="h-40 w-full" />;
	if (query.isError && !query.data) {
		return <div className="space-y-3"><ErrorAlert error={query.error} /><Button variant="outline" onClick={() => void query.refetch()}>{t("common.retry")}</Button></div>;
	}
	return <Outlet key={`${org}/${project}`} />;
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { dashboardApi, dashboardKeys, dashboardsQuery, statsPeriods } from "@/entities/dashboard";
import { meQuery } from "@/entities/session";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { PeriodSelect } from "@/components/period-select";
import { SearchField } from "@/components/search-field";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";
import { DashboardCanvas } from "./dashboard-canvas";
import { dashboardPeriod, parseWidgets } from "./widget-config";

export function DashboardsPage() {
	const { org = "", dashboardId } = useParams();
	const { t } = useTranslation();
	const client = useQueryClient();
	const navigate = useNavigate();
	const { params, apply } = useUrlFilters();
	const period = dashboardPeriod(params);
	const [search, setSearch] = useState("");
	const list = useQuery(dashboardsQuery(org));
	const { data: user } = useQuery(meQuery());
	const dashboards = list.data ?? [];
	const selected = dashboards.find((item) => String(item.id) === dashboardId);
	const widgets = parseWidgets(selected);
	const owned = Boolean(selected && user?.id === selected.user_id);
	const path = `/o/${org}/dashboards`;
	const searchParams = params.size ? `?${params}` : "";
	const create = `${path}/new${searchParams}`;
	const remove = useMutation({
		mutationFn: (id: number) => dashboardApi.remove(org, id),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: dashboardKeys.list(org) });
			navigate(path);
		},
	});

	return (
		<div className="space-y-5">
			<PageHeader title={selected?.name ?? t("dashboards.title")} description={selected ? t(selected.shared ? "dashboards.shared" : "dashboards.personal") : t("dashboards.description")} actions={
				dashboardId ? <>
					<Button asChild variant="outline"><Link to={path}>{t("dashboards.back")}</Link></Button>
					{owned && selected && <>
						<Button asChild variant="outline"><Link to={`${path}/${selected.id}/edit${searchParams}`}>{t("common.edit")}</Link></Button>
						<ConfirmDialog trigger={<Button variant="outline">{t("common.delete")}</Button>} title={t("dashboards.deleteTitle", { name: selected.name })} pending={remove.isPending} onConfirm={() => remove.mutateAsync(selected.id)} />
					</>}
				</> : <Button asChild><Link to={create}>{t("dashboards.create")}</Link></Button>
			} />
			<ErrorAlert error={list.error} />
			{list.isPending && <Skeleton className="h-44" />}
			{selected && <>
				<PeriodSelect value={period} options={statsPeriods} onValueChange={(period) => apply({ period })} />
				<DashboardCanvas org={org} widgets={widgets} period={period} />
			</>}
			{!dashboardId && !list.isPending && !list.error && <>
				{dashboards.length > 0 && <SearchField className="max-w-sm" label={t("dashboards.title")} value={search} onChange={setSearch} />}
				<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
					{dashboards.filter((item) => item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map((item) => (
						<Link key={item.id} to={`${path}/${item.id}`} className="rounded-xl outline-offset-2">
							<Card className="h-full hover:border-ring">
								<CardHeader><CardTitle>{item.name}</CardTitle><CardDescription>{t(item.shared ? "dashboards.shared" : "dashboards.personal")}</CardDescription></CardHeader>
								<CardContent><Badge variant="secondary">{item.widgets.length} · {t("dashboards.widgets")}</Badge></CardContent>
							</Card>
						</Link>
					))}
				</div>
				{!dashboards.length && <EmptyState title={t("dashboards.empty")} description={t("dashboards.emptyDescription")} action={<Button asChild><Link to={create}>{t("dashboards.create")}</Link></Button>} />}
			</>}
			{dashboardId && !selected && list.isSuccess && <EmptyState title={t("common.noResults")} action={<Button asChild variant="outline"><Link to={path}>{t("dashboards.back")}</Link></Button>} />}

		</div>
	);
}

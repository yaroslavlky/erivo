import { useQuery } from "@tanstack/react-query";
import { useUrlFilters } from "@/shared/hooks/use-url-filters";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { dashboardSummaryQuery, statsPeriods, type StatsPeriod } from "@/entities/dashboard";
import { ProjectSelect } from "@/blocks/project-select";
import { Button } from "@/shared/ui/button";
import { PeriodSelect } from "@/components/period-select";
import { ErrorAlert } from "@/components/error-alert";
import { DistributionBars } from "@/components/distribution-bars";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { useFormatters } from "@/shared/hooks/use-formatters";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";

export function OverviewPage() {
	const { org = "" } = useParams();
	const { t } = useTranslation();
	const format = useFormatters();
	const { params, apply } = useUrlFilters();
	const requested = params.get("period") as StatsPeriod | null;
	const period = requested && statsPeriods.includes(requested) ? requested : "24h";
	const project = params.get("project") ?? undefined;
	const { data, isPending, error } = useQuery(dashboardSummaryQuery(org, period, project));
	const filters = new URLSearchParams({ period });
	if (project) filters.set("project", project);
	const issuesFilters = new URLSearchParams();
	if (project) issuesFilters.set("project", project);
	issuesFilters.set("period", "all");
	const outcomes = (data?.outcomes ?? []).slice().sort((left, right) => right.count - left.count);
	const received = outcomes.reduce((sum, item) => sum + item.count, 0);

	return (
		<div className="space-y-6">
			<PageHeader
				title={t("overview.title")}
				description={t("overview.description")}
				actions={<><ProjectSelect org={org} value={project} onValueChange={(project) => apply({ project })} allowAll /><PeriodSelect value={period} options={statsPeriods} onValueChange={(period) => apply({ period })} /></>}
			/>
			<ErrorAlert error={error} />
			<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
				<Link className="rounded-xl outline-offset-2" to={`/o/${org}/issues?${issuesFilters}`}><StatCard
					label={t("overview.unresolved")}
					value={data ? format.number(data.issues.unresolved) : "—"}
					hint={t("overview.issueStatusScope")}
				/></Link>
				<StatCard label={t("overview.events")} value={data ? format.number(data.events) : "—"} hint={t(`periods.${period}`)} />
				<StatCard
					label={t("overview.transactions")}
					value={data ? format.number(data.transactions.count) : "—"}
					hint={t("overview.errorRate", { value: format.percent(data?.transactions.error_rate ?? 0) })}
				/>
				<Link className="rounded-xl outline-offset-2" to={`/o/${org}/logs?${filters}`}><StatCard label={t("overview.logs")} value={data ? format.number(data.logs) : "—"} hint={t(`periods.${period}`)} /></Link>
			</div>
			<div className="grid gap-4 lg:grid-cols-2">
				<Card>
					<CardHeader>
						<div className="flex items-center justify-between gap-2"><CardTitle>{t("overview.performance")}</CardTitle><Button asChild size="xs" variant="outline"><Link to={project ? `/o/${org}/p/${project}/transactions?period=${period}` : `/o/${org}/projects`}>{t(project ? "transactions.title" : "projects.title")}</Link></Button></div>
					</CardHeader>
					<CardContent className="grid grid-cols-3 gap-4">
						<StatCard label="p50" value={format.duration(data?.transactions.p50_ms)} />
						<StatCard label="p95" value={format.duration(data?.transactions.p95_ms)} />
						<StatCard label="p99" value={format.duration(data?.transactions.p99_ms)} />
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<div className="flex items-center justify-between gap-2"><CardTitle>{t("overview.outcomes")}</CardTitle><Button asChild size="xs" variant="outline"><Link to={`/o/${org}/stats?${filters}`}>{t("overview.showStats")}</Link></Button></div>
					</CardHeader>
					<CardContent>
						{isPending && <Skeleton className="h-24 w-full" />}
						{data && data.outcomes.length === 0 && (
							<p className="text-sm text-muted-foreground">{t("common.empty")}</p>
						)}
						{outcomes.length > 0 && <DistributionBars maximum={received} items={outcomes.map(({ outcome, count }) => ({
							key: outcome,
							label: t(`outcomes.${outcome}`, { defaultValue: outcome }),
							value: count,
							formatted: format.number(count),
							detail: format.percent(received > 0 ? count / received : 0),
							color: outcome === "accepted" ? "var(--chart-2)" : "var(--chart-3)",
							to: `/o/${org}/stats?${new URLSearchParams({ ...Object.fromEntries(filters), outcome })}`,
						}))} />}
					</CardContent>
				</Card>
			</div>
		</div>
	);
}

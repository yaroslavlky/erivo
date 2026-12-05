import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/empty-state";
import type { DashboardWidget, StatsPeriod } from "@/entities/dashboard";
import { cn } from "@/shared/lib/utils";
import { WidgetValue } from "./dashboard-widget";
import { projectsWithIngestion, widgetWidth } from "./widget-config";

export function DashboardCanvas({ org, widgets, period, selection }: {
	org: string;
	widgets: DashboardWidget[];
	period: StatsPeriod;
	selection?: { index: number; select: (index: number) => void; ids: string[] };
}) {
	const { t } = useTranslation();
	const ingestion = projectsWithIngestion(widgets);
	if (!widgets.length) return <EmptyState title={t("dashboards.widget.noWidgets")} />;
	return (
		<div className="@container/dashboard">
			<div className="grid items-start gap-4 @xl/dashboard:grid-cols-2 @4xl/dashboard:grid-cols-4">
				{widgets.map((widget, index) => (
					<div key={selection?.ids[index] ?? index} className={cn(
						widgetWidth(widget),
						selection?.index === index && "rounded-lg ring-2 ring-ring ring-offset-2 ring-offset-background",
					)}>
						{selection && <button
							type="button"
							aria-pressed={selection.index === index}
							className="block w-full truncate px-3 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground"
							onClick={() => selection.select(index)}
						>{t("dashboards.editor.selectWidget", { title: widget.title || t(`dashboards.widget.types.${widget.type}`) })}</button>}
						<WidgetValue org={org} widget={widget} period={period} includeIngestion={ingestion.has(widget.project_slug ?? "")} preview={Boolean(selection)} />
					</div>
				))}
			</div>
		</div>
	);
}

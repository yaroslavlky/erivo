import { useTranslation } from "react-i18next";
import { JsonViewer } from "@/components/overtrue/json-viewer";

export function JsonView({ value, title }: { value: unknown; title?: string }) {
	const { t } = useTranslation();
	return (
		<JsonViewer
			data={value}
			title={title}
			rootName="payload"
			labels={{
				tree: t("json.tree"),
				search: t("json.search"),
				clearSearch: t("json.clearSearch"),
				previousMatch: t("json.previousMatch"),
				nextMatch: t("json.nextMatch"),
				noMatches: t("json.noMatches"),
				expandAll: t("json.expandAll"),
				collapseAll: t("json.collapseAll"),
				copyJson: t("json.copyJson"),
				copyPath: t("json.copyPath"),
				copyValue: t("json.copyValue"),
				copied: t("json.copied"),
				showMore: t("json.showMore"),
				showLess: t("json.showLess"),
				root: t("json.root"),
				statusHint: t("json.statusHint"),
			}}
		/>
	);
}

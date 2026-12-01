import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { organizationsQuery } from "@/entities/organization";
import { CreateOrganizationDialog } from "@/blocks/create-organization-dialog";
import { OptionPicker } from "@/components/option-picker";
import { Button } from "@/shared/ui/button";

export function OrgSwitcher({ org, pathname }: { org?: string; pathname?: string }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const [createOpen, setCreateOpen] = useState(false);
	const { data: organizations = [], isPending } = useQuery(organizationsQuery());
	const items = organizations.map((item) => ({ value: item.slug, label: item.name }));
	const rootSections = new Set(["overview", "issues", "live", "dashboards", "projects", "logs", "releases", "monitors", "stats", "members", "settings"]);

	function choose([next]: string[]) {
		if (next === "create") { setCreateOpen(true); return; }
		if (!next?.startsWith("org:")) { navigate("/"); return; }
		const slug = next.slice(4);
		const section = pathname?.split("/")[3] ?? "";
		navigate(`/o/${slug}/${rootSections.has(section) ? section : section === "p" ? "projects" : "overview"}`);
	}

	return (
		<>
			{organizations.length === 0 && !isPending ? (
				<Button variant="outline" onClick={() => setCreateOpen(true)}>{t("orgs.create")}</Button>
			) : (
				<OptionPicker label={t("orgs.select")} placeholder={t("orgs.all")} items={[...items.map((item) => ({ ...item, value: `org:${item.value}` })), { value: "create", label: t("orgs.create") }]} values={org ? [`org:${org}`] : []} onChange={choose} disabled={isPending} />
			)}
			<CreateOrganizationDialog open={createOpen} onOpenChange={setCreateOpen} />
		</>
	);
}

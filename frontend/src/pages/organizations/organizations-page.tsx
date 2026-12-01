import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { organizationsQuery } from "@/entities/organization";
import { CreateOrganizationDialog } from "@/blocks/create-organization-dialog";
import { SearchField } from "@/components/search-field";
import { EmptyState } from "@/components/empty-state";
import { ErrorAlert } from "@/components/error-alert";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/shared/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";

export function OrganizationsPage() {
	const { t } = useTranslation();
	const [createOpen, setCreateOpen] = useState(false);
	const [search, setSearch] = useState("");
	const { data, isPending, error } = useQuery(organizationsQuery());
	const recent = localStorage.getItem("erivo.recentOrg");
	const rows = (data ?? []).filter((item) => [item.name, item.slug].join(" ").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
	rows.sort((a, b) => Number(b.slug === recent) - Number(a.slug === recent));

	return (
		<div className="space-y-6">
			<PageHeader
				title={t("orgs.title")}
				description={t("orgs.description")}
				actions={<Button onClick={() => setCreateOpen(true)}>{t("orgs.create")}</Button>}
			/>
			<ErrorAlert error={error} />
			{Boolean(data?.length) && <SearchField className="max-w-sm" label={t("orgs.search")} value={search} onChange={setSearch} />}
			{isPending && (
				<div className="grid gap-4 md:grid-cols-3">
					{Array.from({ length: 3 }).map((_, index) => (
						<Skeleton key={index} className="h-24" />
					))}
				</div>
			)}
			{data && data.length === 0 && (
				<EmptyState
					title={t("orgs.empty")}
					description={t("orgs.emptyDescription")}
					action={<Button onClick={() => setCreateOpen(true)}>{t("orgs.create")}</Button>}
				/>
			)}
			<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
				{rows.map((org) => (
					<Link key={org.slug} to={`/o/${org.slug}/overview`} className="rounded-xl outline-offset-2">
						<Card className="h-full transition-colors hover:border-ring">
							<CardHeader>
								<CardTitle>{org.name}</CardTitle>
								<CardDescription>{org.slug}{org.slug === recent ? ` · ${t("orgs.recent")}` : ""}</CardDescription>
							</CardHeader>
						</Card>
					</Link>
				))}
			</div>
			<CreateOrganizationDialog open={createOpen} onOpenChange={setCreateOpen} />
		</div>
	);
}

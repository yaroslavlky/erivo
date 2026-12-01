import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AltArrowLeftIcon } from "@solar-icons/react/linear/alt-arrow-left";
import { AltArrowRightIcon } from "@solar-icons/react/linear/alt-arrow-right";
import { Button } from "@/shared/ui/button";
import { Pagination, PaginationContent, PaginationItem } from "@/shared/ui/pagination";

export function CursorPagination({ previous, next, href, count }: {
	previous?: string | null;
	next?: string | null;
	href: (cursor: string) => string;
	count?: number;
}) {
	const { t } = useTranslation();
	return (
		<div className="flex flex-wrap items-center justify-between gap-2">
			{count !== undefined && <p className="text-xs text-muted-foreground">{t("common.pageRows", { count })}</p>}
			{(previous || next) && (
				<Pagination aria-label={t("common.pagination")} className="m-0 ml-auto w-auto">
					<PaginationContent>
						<PaginationItem>
							{previous ? (
								<Button asChild variant="outline" size="sm">
									<Link to={href(previous)} preventScrollReset><AltArrowLeftIcon />{t("common.previous")}</Link>
								</Button>
							) : <Button variant="outline" size="sm" disabled><AltArrowLeftIcon />{t("common.previous")}</Button>}
						</PaginationItem>
						<PaginationItem>
							{next ? (
								<Button asChild variant="outline" size="sm">
									<Link to={href(next)} preventScrollReset>{t("common.next")}<AltArrowRightIcon /></Link>
								</Button>
							) : <Button variant="outline" size="sm" disabled>{t("common.next")}<AltArrowRightIcon /></Button>}
						</PaginationItem>
					</PaginationContent>
				</Pagination>
			)}
		</div>
	);
}

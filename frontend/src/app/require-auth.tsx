import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation } from "react-router";
import { meQuery } from "@/entities/session";
import { FullPageLoading } from "@/components/loading";
import { useTranslation } from "react-i18next";
import { ErrorAlert } from "@/components/error-alert";
import { ApiError } from "@/shared/api/unwrap";
import { Button } from "@/shared/ui/button";
import { getToken } from "@/shared/api/token";

export function RequireAuth() {
	const location = useLocation();
	const { t } = useTranslation();
	const hasToken = Boolean(getToken());
	const me = useQuery({ ...meQuery(), enabled: hasToken });

	if (!hasToken || (me.error instanceof ApiError && me.error.status === 401)) {
		return <Navigate to="/login" replace state={{ from: location.pathname + location.search + location.hash }} />;
	}
	if (me.isPending) {
		return <FullPageLoading />;
	}
	if (me.isError && !me.data) {
		return <main className="mx-auto mt-24 grid max-w-md gap-4 p-4"><ErrorAlert error={me.error} /><Button onClick={() => void me.refetch()}>{t("common.retry")}</Button></main>;
	}
	return <Outlet />;
}

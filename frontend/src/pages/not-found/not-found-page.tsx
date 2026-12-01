import { Link, useMatch } from "react-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";

export function NotFoundPage() {
	const { t } = useTranslation();
	const org = useMatch("/o/:org/*")?.params.org;

	return (
		<main className="flex min-h-svh items-center justify-center p-4">
			<Card className="w-full max-w-md">
				<CardHeader>
					<CardTitle><h1>{t("pages.notFound.title")}</h1></CardTitle>
					<CardDescription>{t("pages.notFound.description")}</CardDescription>
				</CardHeader>
				<CardContent>
					<Button asChild>
						<Link to={org ? `/o/${org}/overview` : "/"}>{t("pages.notFound.back")}</Link>
					</Button>
				</CardContent>
			</Card>
		</main>
	);
}

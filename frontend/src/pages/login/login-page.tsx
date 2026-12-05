import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";
import { z } from "zod";
import { meQuery, sessionApi } from "@/entities/session";
import { ErrorAlert } from "@/components/error-alert";
import { clearAuthReturn, getAuthReturn } from "@/shared/lib/auth-return";
import { setToken } from "@/shared/api/token";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Logo } from "@/components/logo";
import { ThemeSwitch } from "@/components/theme-switch";

const schema = z.object({
	email: z.string().trim().email(),
	password: z.string().min(1),
});

type FormValues = z.infer<typeof schema>;

export function LoginPage() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const location = useLocation();
	const queryClient = useQueryClient();
	const [error, setError] = useState<unknown>(null);
	const form = useForm<FormValues>({
		resolver: zodResolver(schema),
		defaultValues: { email: "", password: "" },
	});
	const from = getAuthReturn(location.state);

	const onSubmit = form.handleSubmit(async (values) => {
		setError(null);
		try {
			const issued = await sessionApi.login(values);
			setToken(issued.token);
			await queryClient.fetchQuery(meQuery());
			clearAuthReturn();
			navigate(from, { replace: true });
		} catch (cause) {
			setError(cause);
		}
	});

	return (
		<main className="relative flex min-h-svh items-center justify-center p-4 pt-16 sm:pt-4">
			<ThemeSwitch className="absolute top-4 right-4" />
			<Card className="w-full max-w-sm">
				<CardHeader className="items-center text-center">
					<Logo className="mb-2 h-6 w-auto" />
					<CardTitle><h1>{t("auth.loginTitle")}</h1></CardTitle>
					<CardDescription>{t("auth.loginDescription")}</CardDescription>
				</CardHeader>
				<CardContent>
					<form id="login" onSubmit={onSubmit} noValidate>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor="login-email">{t("auth.email")}</FieldLabel>
								<Input id="login-email" type="email" autoComplete="email" aria-invalid={Boolean(form.formState.errors.email)} {...form.register("email")} />
								{form.formState.errors.email && <FieldError>{t("auth.invalidEmail")}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor="login-password">{t("auth.password")}</FieldLabel>
								<Input
									id="login-password"
									type="password"
									autoComplete="current-password"
									aria-invalid={Boolean(form.formState.errors.password)} {...form.register("password")}
								/>
								{form.formState.errors.password && <FieldError>{t("auth.passwordRequired")}</FieldError>}
							</Field>
						</FieldGroup>
						<div className="mt-4">
							<ErrorAlert error={error} />
						</div>
					</form>
				</CardContent>
				<CardFooter className="flex-col gap-3">
					<Button type="submit" form="login" className="w-full" disabled={form.formState.isSubmitting}>
						{t("auth.login")}
					</Button>
					<p className="text-sm text-muted-foreground">
						{t("auth.noAccount")} <Link className="underline" to="/register" state={location.state}>{t("auth.register")}</Link>
					</p>
				</CardFooter>
			</Card>
		</main>
	);
}

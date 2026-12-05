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
	password: z.string().min(8),
});

type FormValues = z.infer<typeof schema>;

export function RegisterPage() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const location = useLocation();
	const queryClient = useQueryClient();
	const [error, setError] = useState<unknown>(null);
	const form = useForm<FormValues>({
		resolver: zodResolver(schema),
		defaultValues: { email: "", password: "" },
	});

	const onSubmit = form.handleSubmit(async (values) => {
		setError(null);
		try {
			await sessionApi.register(values);
			const issued = await sessionApi.login(values);
			setToken(issued.token);
			await queryClient.fetchQuery(meQuery());
			const from = getAuthReturn(location.state);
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
					<CardTitle><h1>{t("auth.registerTitle")}</h1></CardTitle>
					<CardDescription>{t("auth.registerDescription")}</CardDescription>
				</CardHeader>
				<CardContent>
					<form id="register" onSubmit={onSubmit} noValidate>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor="register-email">{t("auth.email")}</FieldLabel>
								<Input id="register-email" type="email" autoComplete="email" aria-invalid={Boolean(form.formState.errors.email)} {...form.register("email")} />
								{form.formState.errors.email && <FieldError>{t("auth.invalidEmail")}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor="register-password">{t("auth.password")}</FieldLabel>
								<Input
									id="register-password"
									type="password"
									autoComplete="new-password"
									aria-invalid={Boolean(form.formState.errors.password)} {...form.register("password")}
								/>
								{form.formState.errors.password && <FieldError>{t("auth.passwordLength")}</FieldError>}
							</Field>
						</FieldGroup>
						<div className="mt-4">
							<ErrorAlert error={error} />
						</div>
					</form>
				</CardContent>
				<CardFooter className="flex-col gap-3">
					<Button type="submit" form="register" className="w-full" disabled={form.formState.isSubmitting}>
						{t("auth.register")}
					</Button>
					<p className="text-sm text-muted-foreground">
						{t("auth.haveAccount")} <Link className="underline" to="/login" state={location.state}>{t("auth.login")}</Link>
					</p>
				</CardFooter>
			</Card>
		</main>
	);
}

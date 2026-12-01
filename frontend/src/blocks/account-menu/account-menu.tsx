import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { meQuery, sessionApi } from "@/entities/session";
import { clearToken } from "@/shared/api/token";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

export function AccountMenu() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { data: me } = useQuery(meQuery());

	const logout = useMutation({
		mutationFn: sessionApi.logout,
		onSettled: () => {
			clearToken();
			queryClient.clear();
			navigate("/login", { replace: true });
		},
	});

	const initial = me?.email.charAt(0).toUpperCase() ?? "?";

	return (
		<DropdownMenu>
			<DropdownMenuTrigger className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
				<Avatar className="size-8">
					<AvatarFallback>{initial}</AvatarFallback>
				</Avatar>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-60">
				<DropdownMenuGroup>
					<DropdownMenuLabel className="truncate font-normal text-muted-foreground">
						{me?.email}
					</DropdownMenuLabel>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem onSelect={() => navigate("/account")}>
					{t("account.title")}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => navigate("/")}>{t("orgs.title")}</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuItem variant="destructive" onSelect={() => logout.mutate()}>
					{t("auth.logout")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/shared/ui/alert-dialog";
import { buttonVariants } from "@/shared/ui/button";
import { ErrorAlert } from "@/components/error-alert";

export function ConfirmDialog({
	trigger,
	title,
	description,
	confirmLabel,
	pending,
	onConfirm,
}: {
	trigger: ReactNode;
	title: ReactNode;
	description?: ReactNode;
	confirmLabel?: ReactNode;
	pending?: boolean;
	onConfirm: () => Promise<unknown>;
}) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const [error, setError] = useState<unknown>();

	return (
		<AlertDialog open={open} onOpenChange={(next) => {
			if (pending && !next) return;
			setOpen(next);
			setError(undefined);
		}}>
			<AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{title}</AlertDialogTitle>
					{description && <AlertDialogDescription>{description}</AlertDialogDescription>}
				</AlertDialogHeader>
				<ErrorAlert error={error} />
				<AlertDialogFooter>
					<AlertDialogCancel disabled={pending}>{t("common.cancel")}</AlertDialogCancel>
					<AlertDialogAction
						className={buttonVariants({ variant: "destructive" })}
						disabled={pending}
						onClick={async (event) => {
							event.preventDefault();
							setError(undefined);
							try {
								await onConfirm();
								setOpen(false);
							} catch (cause) {
								setError(cause);
							}
						}}
					>
						{confirmLabel ?? t("common.delete")}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

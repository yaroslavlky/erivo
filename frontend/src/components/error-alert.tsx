import { DangerCircleIcon } from "@solar-icons/react/linear/danger-circle";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/alert";

export function ErrorAlert({ error, title }: { error: unknown; title?: string }) {
	if (!error) {
		return null;
	}
	const message = error instanceof Error ? error.message : String(error);

	return (
		<Alert variant="destructive">
			<DangerCircleIcon />
			{title && <AlertTitle>{title}</AlertTitle>}
			<AlertDescription>{message}</AlertDescription>
		</Alert>
	);
}

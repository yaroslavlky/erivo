import { Spinner } from "@/shared/ui/spinner";

export function FullPageLoading() {
	return (
		<div className="flex min-h-svh items-center justify-center">
			<Spinner className="size-6" />
		</div>
	);
}

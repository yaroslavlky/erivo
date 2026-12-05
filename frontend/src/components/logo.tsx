import type { ImgHTMLAttributes } from "react";
import { cn } from "@/shared/lib/utils";

export function Logo({
	alt = "ERIVO",
	className,
	...props
}: ImgHTMLAttributes<HTMLImageElement>) {
	return <img src="/brand/erivo-logo-horizontal-white.svg" alt={alt} className={cn("invert dark:invert-0", className)} {...props} />;
}

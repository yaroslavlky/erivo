import type { ImgHTMLAttributes } from "react";

export function Logo({
	alt = "ERIVO",
	...props
}: ImgHTMLAttributes<HTMLImageElement>) {
	return <img src="/brand/erivo-logo-horizontal-white.svg" alt={alt} {...props} />;
}

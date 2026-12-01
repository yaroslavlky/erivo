import { RouterProvider } from "react-router";
import { Providers } from "@/app/providers";
import { router } from "@/app/router";
import "@/shared/i18n";

export function App() {
	return (
		<Providers>
			<RouterProvider router={router} />
		</Providers>
	);
}

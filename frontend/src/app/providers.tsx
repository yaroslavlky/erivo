import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { queryClient } from "@/shared/api/query-client";
import { Toaster } from "@/shared/ui/sonner";
import { TooltipProvider } from "@/shared/ui/tooltip";

export function Providers({ children }: { children: ReactNode }) {
	return (
		<ThemeProvider attribute="class" storageKey="erivo.theme" defaultTheme="dark" enableSystem={false} enableColorScheme={false}>
			<QueryClientProvider client={queryClient}>
				<TooltipProvider>
					{children}
					<Toaster position="bottom-right" />
				</TooltipProvider>
			</QueryClientProvider>
		</ThemeProvider>
	);
}

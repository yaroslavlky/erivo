import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { highlightCode, type CodeColorTheme } from "@/shared/lib/highlighter";

export function useHighlightedCode(code: string, language: string) {
	const { theme } = useTheme();
	const colorTheme: CodeColorTheme = theme === "light" ? "github-light" : "github-dark";
	const [result, setResult] = useState<{
		code: string;
		language: string;
		colorTheme: CodeColorTheme;
		lines: Awaited<ReturnType<typeof highlightCode>>;
	}>();

	useEffect(() => {
		// Avoid blocking the UI on unusually large or minified source snippets.
		if (!language || code.length > 50_000 || code.split("\n").some((line) => line.length > 2_000)) return;
		let active = true;
		void highlightCode(code, language, colorTheme).then((lines) => {
			if (active) setResult({ code, language, colorTheme, lines });
		}).catch(() => {});
		return () => { active = false; };
	}, [code, language, colorTheme]);

	return result?.code === code && result.language === language && result.colorTheme === colorTheme ? result.lines : null;
}

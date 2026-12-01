import { useEffect, useState } from "react";
import { highlightCode } from "@/shared/lib/highlighter";

export function useHighlightedCode(code: string, language: string) {
	const [result, setResult] = useState<{
		code: string;
		language: string;
		lines: Awaited<ReturnType<typeof highlightCode>>;
	}>();

	useEffect(() => {
		// Avoid blocking the UI on unusually large or minified source snippets.
		if (!language || code.length > 50_000 || code.split("\n").some((line) => line.length > 2_000)) return;
		let active = true;
		void highlightCode(code, language).then((lines) => {
			if (active) setResult({ code, language, lines });
		}).catch(() => {});
		return () => { active = false; };
	}, [code, language]);

	return result?.code === code && result.language === language ? result.lines : null;
}

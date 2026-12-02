import { defaultLanguage, type Language } from "@/shared/i18n";

export const repositoryUrl = "https://github.com/yaroslavlky/erivo";

export const localePaths = { ru: "", en: "en/" } satisfies Record<Language, string>;
export const localeEntries = { index: defaultLanguage, "en/index": "en" } as const;

export function localeUrls(base: URL) {
	return { ru: new URL(localePaths.ru, base).href, en: new URL(localePaths.en, base).href };
}

export function localeAssetPrefix(language: Language) {
	return language === defaultLanguage ? "./" : "../";
}

export function getSiteUrl(value = "https://yaroslavlky.github.io/erivo/") {
	const url = new URL(value);
	if (!["https:", "http:"].includes(url.protocol) || url.search || url.hash || url.username || url.password) {
		throw new Error("LANDING_URL must be an HTTP(S) base URL without credentials, query, or fragment.");
	}
	if (!url.pathname.endsWith("/")) url.pathname += "/";
	return url;
}

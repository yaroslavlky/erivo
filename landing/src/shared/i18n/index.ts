import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en.json";
import ru from "./ru.json";

export const supportedLanguages = ["ru", "en"] as const;
export type Language = (typeof supportedLanguages)[number];
export const defaultLanguage: Language = "ru";
const dictionaries = { ru, en } satisfies Record<Language, typeof ru>;

declare module "i18next" {
	interface CustomTypeOptions {
		resources: { translation: typeof ru };
	}
}

export async function createI18n(language: Language) {
	const i18n = createInstance();
	await i18n.use(initReactI18next).init({
		resources: {
			ru: { translation: dictionaries.ru },
			en: { translation: dictionaries.en },
		},
		lng: language,
		fallbackLng: "en",
		supportedLngs: supportedLanguages,
		interpolation: { escapeValue: false },
	});
	return i18n;
}

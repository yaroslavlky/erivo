import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import en from "@/shared/i18n/en.json";
import ru from "@/shared/i18n/ru.json";

export const supportedLanguages = ["ru", "en"] as const;
export type Language = (typeof supportedLanguages)[number];

void i18next.use(initReactI18next).init({
	resources: {
		ru: { translation: ru },
		en: { translation: en },
	},
	lng: localStorage.getItem("erivo.language") === "en" ? "en" : "ru",
	fallbackLng: "en",
	supportedLngs: supportedLanguages,
	interpolation: {
		escapeValue: false,
	},
});

function syncLanguage(language: string) {
	document.documentElement.lang = language;
	localStorage.setItem("erivo.language", language);
}

i18next.on("languageChanged", syncLanguage);
if (i18next.resolvedLanguage) syncLanguage(i18next.resolvedLanguage);

export { i18next };

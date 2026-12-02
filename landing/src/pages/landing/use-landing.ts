import { useTranslation } from "react-i18next";
import { localeAssetPrefix, localePaths, repositoryUrl } from "@/shared/lib/site";

export function useLanding() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === "en" ? "en" : "ru";
  const assets = `${localeAssetPrefix(language)}assets/`;
  const alternateLang = language === "ru" ? "en" : "ru";

  return {
    t,
    language,
    assets,
    repo: repositoryUrl,
    alternateLang,
    alternateLabel: alternateLang.toUpperCase(),
    alternatePath: localeAssetPrefix(language) + localePaths[alternateLang],
  };
}

import type { TFunction } from "i18next";
import { defaultLanguage, type Language } from "@/shared/i18n";
import { localeAssetPrefix, localeUrls, repositoryUrl } from "@/shared/lib/site";

const locales = { en: "en_US", ru: "ru_RU" };

export function DocumentHead({ language, site, t }: { language: Language; site: URL; t: TFunction }) {
	const assets = `${localeAssetPrefix(language)}assets/`;
	const urls = localeUrls(site);
	const title = t("title");
	const description = t("description");
	const canonical = urls[language];
	const socialImage = new URL("assets/img/og.png", site).href;
	const socialAlt = `Erivo · ${t("heroTitle")}`;
	const alternate = language === "ru" ? "en" : "ru";
	const schema = JSON.stringify({
		"@context": "https://schema.org",
		"@type": "WebSite",
		name: "Erivo",
		url: canonical,
		description,
		inLanguage: language,
		about: {
			"@type": "SoftwareApplication",
			name: "Erivo",
			url: canonical,
			sameAs: repositoryUrl,
			applicationCategory: "DeveloperApplication",
			softwareRequirements: "Docker Compose",
			description,
		},
	}).replaceAll("<", "\\u003c");

	return (
		<>
			<meta name="description" content={description} />
			<meta name="theme-color" content="#030303" />
			<meta name="page-type" content="software" />
			<meta name="site-kind" content="software" />
			<link rel="canonical" href={canonical} />
			<link rel="alternate" hrefLang="en" href={urls.en} />
			<link rel="alternate" hrefLang="ru" href={urls.ru} />
			<link rel="alternate" hrefLang="x-default" href={urls[defaultLanguage]} />
			<meta property="og:type" content="website" />
			<meta property="og:site_name" content="Erivo" />
			<meta property="og:title" content={title} />
			<meta property="og:description" content={description} />
			<meta property="og:url" content={canonical} />
			<meta property="og:locale" content={locales[language]} />
			<meta property="og:locale:alternate" content={locales[alternate]} />
			<meta property="og:image" content={socialImage} />
			<meta property="og:image:alt" content={socialAlt} />
			<meta property="og:image:width" content="512" />
			<meta property="og:image:height" content="512" />
			<meta name="twitter:card" content="summary" />
			<meta name="twitter:title" content={title} />
			<meta name="twitter:description" content={description} />
			<meta name="twitter:image" content={socialImage} />
			<meta name="twitter:image:alt" content={socialAlt} />
			<link rel="icon" href={`${assets}img/favicon.ico`} sizes="any" />
			<link rel="preconnect" href="https://fonts.googleapis.com" />
			<link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
			<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400&display=swap" />
			<link rel="stylesheet" href={`${assets}css/style.css`} />
			<link rel="apple-touch-icon" href={`${assets}img/apple-touch-icon.png`} />
			<script type="application/ld+json">{schema}</script>
		</>
	);
}

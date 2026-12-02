import { useLanding } from "./use-landing";

export function SiteFooter() {
  const { assets, t } = useLanding();
  return (
    <footer className="border-t border-white/10 py-10">
      <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-4 px-5 md:flex-row md:px-8">
        <img src={`${assets}img/icon.svg`} alt="Erivo" className="h-8 w-auto" />
        <p className="text-xs text-base-content/50">{t("footer")}</p>
      </div>
    </footer>
  );
}

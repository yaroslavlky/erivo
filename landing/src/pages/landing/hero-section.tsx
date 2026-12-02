import type { CSSProperties } from "react";
import { useLanding } from "./use-landing";
import { CopyButton } from "@/components/copy-button";
import { LiveFeed } from "./live-feed";

export function HeroSection() {
  const { assets, t } = useLanding();
  return (
    <section className="hero pt-36 md:pt-44 text-center">
      <div className="beam" aria-hidden="true" />
      <div className="flare" aria-hidden="true" />
      <div className="relative z-10 mx-auto max-w-[1200px] px-5 md:px-8">
        <h1 style={{"--i": "0"} as CSSProperties} className="st h-hero metal mx-auto max-w-[760px]">{t("heroTitle")}</h1>
        <p style={{"--i": "1"} as CSSProperties} className="st mx-auto mt-5 max-w-[560px]">{t("heroBody")}</p>
        <div style={{"--i": "2"} as CSSProperties} className="st glass mx-auto mt-9 flex max-w-[560px] items-center gap-2 rounded-full p-2 pl-5 text-left">
          <code id="cmd" className="min-w-0 flex-1 truncate font-mono text-xs sm:text-sm text-base-content" style={{"fontFamily": "'Geist Mono',monospace"}}>{"docker compose -f compose.lite.yaml up -d --build"}</code>
          {"\n   "}
          <CopyButton />
        </div>
        <p className="mt-3 text-xs text-base-content/50">{t("heroHint")}</p>
        <div style={{"--i": "4"} as CSSProperties} className="st relative mx-auto mt-14 max-w-[1100px]">
          <div className="tilt" id="tilt">
            <img className="shot w-full" src={`${assets}img/issues.webp`} width="1440" height="1040" alt={t("issuesAlt")} />
          </div>
          <aside className="chip hidden md:block w-[270px] -left-6 top-[42%]" aria-label={t("feedAlt")}>
            <div className="mb-2 flex items-center gap-2 text-base-content"><span className="relative flex size-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-success" /></span>{t("live")}</div>
            <LiveFeed />
          </aside>
          <aside className="chip hidden md:block -right-4 top-[16%]" style={{"animationDelay": "-3s"}} aria-label={t("migrationAlt")}>
            <p className="mb-1 text-base-content">{t("dsnChange")}</p>
            <pre className="text-[11px] leading-5" style={{"fontFamily": "'Geist Mono',monospace"}}><span className="text-error">{"- o42.ingest.sentry.io/7"}</span>{"\n"}<span className="text-success">{"+ errors.yourco.dev/1"}</span></pre>
          </aside>
        </div>
      </div>
    </section>
  );
}

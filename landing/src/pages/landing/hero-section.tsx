import type { CSSProperties } from "react";
import { useLanding } from "./use-landing";
import { CopyButton } from "@/components/copy-button";

export function HeroSection() {
  const { assets, language, t } = useLanding();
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
            <img className="shot w-full" src={`${assets}img/overview-${language}.webp`} width="1440" height="1040" alt={t("overviewAlt")} />
          </div>
        </div>
      </div>
    </section>
  );
}

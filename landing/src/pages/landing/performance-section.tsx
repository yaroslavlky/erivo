import { useLanding } from "./use-landing";

export function PerformanceSection() {
  const { t } = useLanding();
  return (
    <section id="performance" className="mx-auto max-w-[1100px] px-5 md:px-8 py-20 text-center">
      <h2 className="h-sec metal">{t("performanceTitle")}</h2>
      <div className="stats stats-vertical md:stats-horizontal mt-12 w-full border border-white/10 bg-base-200">
        <div className="stat">
          <div className="stat-title">{t("benchmarkIngest")}</div>
          <div className="stat-value text-base-content"><span data-n="866">{"866"}</span>{" RPS"}</div>
          <div className="stat-desc">{t("benchmarkIngestP99")}</div>
        </div>
        <div className="stat">
          <div className="stat-title">{t("benchmarkPipeline")}</div>
          <div className="stat-value text-base-content"><span data-n="1287">{t("benchmarkEventsValue")}</span>{"/s"}</div>
          <div className="stat-desc">{t("benchmarkEvents")}</div>
        </div>
        <div className="stat">
          <div className="stat-title">{"Stats API"}</div>
          <div className="stat-value text-base-content"><span data-n="413">{"413"}</span>{" RPS"}</div>
          <div className="stat-desc">{t("benchmarkStatsP99")}</div>
        </div>
        <div className="stat">
          <div className="stat-title">{t("benchmarkMemory")}</div>
          <div className="stat-value text-base-content"><span data-n="200">{"200"}</span>{" MiB"}</div>
          <div className="stat-desc">{t("benchmarkRss")}</div>
        </div>
      </div>
      <p className="mt-4 text-xs text-base-content/50">{t("benchmarkContext")}</p>
      <div className="bento bars mt-6 !p-8">
        <div className="mb-6 text-left">
          <h3 className="text-lg font-medium text-base-content">{t("profilesTitle")}</h3>
        </div>
        <div className="grid gap-10 md:grid-cols-3">
          <div className="text-left">
            <h3 className="text-base font-medium text-base-content">{t("profilesIngest")}</h3>
            <p className="mb-4 text-xs text-base-content/50">{t("higherBetter")}</p>
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 text-left">{"Lite"}</span>
                <div className="h-2 flex-1 rounded-full bg-white/5">
                  <div className="bar h-2 rounded-full" style={{"width": "100%", "background": "#8a93a8", "transitionDelay": "0ms"}} />
                </div>
                <span className="w-10 text-right tabular-nums text-base-content">{"706"}</span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 text-left">{"Pro"}</span>
                <div className="h-2 flex-1 rounded-full bg-white/5">
                  <div className="bar h-2 rounded-full" style={{"width": "92%", "background": "#2875ff", "transitionDelay": "140ms"}} />
                </div>
                <span className="w-10 text-right tabular-nums text-base-content">{"653"}</span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 text-left">{"Pro + DuckDB"}</span>
                <div className="h-2 flex-1 rounded-full bg-white/5">
                  <div className="bar h-2 rounded-full" style={{"width": "96%", "background": "#65dcff", "transitionDelay": "280ms"}} />
                </div>
                <span className="w-10 text-right tabular-nums text-base-content">{"679"}</span>
              </div>
            </div>
          </div>
          <div className="text-left">
            <h3 className="text-base font-medium text-base-content">{t("profilesIssues")}</h3>
            <p className="mb-4 text-xs text-base-content/50">{t("higherBetter")}</p>
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 text-left">{"Lite"}</span>
                <div className="h-2 flex-1 rounded-full bg-white/5">
                  <div className="bar h-2 rounded-full" style={{"width": "62%", "background": "#8a93a8", "transitionDelay": "0ms"}} />
                </div>
                <span className="w-10 text-right tabular-nums text-base-content">{"254"}</span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 text-left">{"Pro"}</span>
                <div className="h-2 flex-1 rounded-full bg-white/5">
                  <div className="bar h-2 rounded-full" style={{"width": "99%", "background": "#2875ff", "transitionDelay": "140ms"}} />
                </div>
                <span className="w-10 text-right tabular-nums text-base-content">{"409"}</span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 text-left">{"Pro + DuckDB"}</span>
                <div className="h-2 flex-1 rounded-full bg-white/5">
                  <div className="bar h-2 rounded-full" style={{"width": "100%", "background": "#65dcff", "transitionDelay": "280ms"}} />
                </div>
                <span className="w-10 text-right tabular-nums text-base-content">{"412"}</span>
              </div>
            </div>
          </div>
          <div className="text-left">
            <h3 className="text-base font-medium text-base-content">{t("profilesAnalytics")}</h3>
            <p className="mb-4 text-xs text-base-content/50">{t("lowerBetter")}</p>
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 text-left">{"Lite"}</span>
                <div className="h-2 flex-1 rounded-full bg-white/5">
                  <div className="bar h-2 rounded-full" style={{"width": "100%", "background": "#8a93a8", "transitionDelay": "0ms"}} />
                </div>
                <span className="w-10 text-right tabular-nums text-base-content">{"274"}</span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 text-left">{"Pro"}</span>
                <div className="h-2 flex-1 rounded-full bg-white/5">
                  <div className="bar h-2 rounded-full" style={{"width": "85%", "background": "#2875ff", "transitionDelay": "140ms"}} />
                </div>
                <span className="w-10 text-right tabular-nums text-base-content">{"234"}</span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 shrink-0 text-left">{"Pro + DuckDB"}</span>
                <div className="h-2 flex-1 rounded-full bg-white/5">
                  <div className="bar h-2 rounded-full" style={{"width": "51%", "background": "#65dcff", "transitionDelay": "280ms"}} />
                </div>
                <span className="w-10 text-right tabular-nums text-base-content">{"141"}</span>
              </div>
            </div>
          </div>
        </div>
        <p className="mt-6 text-left text-xs text-base-content/50">{t("benchmarkNote")}</p>
      </div>
      <div className="collapse collapse-arrow mx-auto mt-10 max-w-[700px] border border-white/10 bg-base-200 text-left">
        <input type="checkbox" aria-label={t("limitationsToggle")} />
        <div className="collapse-title text-base-content">{t("limitationsTitle")}</div>
        <div className="collapse-content text-sm">
          <ul className="list-disc space-y-1 pl-5">
            <li>{t("limitationsApi")}</li>
            <li>{t("limitationsHealth")}</li>
            <li>{t("limitationsEnterprise")}</li>
            <li>{t("limitationsReplay")}</li>
            <li>{t("limitationsSetup")}</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

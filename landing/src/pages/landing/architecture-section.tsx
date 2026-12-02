import { useLanding } from "./use-landing";

// Sentry, FastAPI, PostgreSQL and MCP use their brand marks. Valkey is from
// https://valkey.io/img/valkey-horizontal.svg with its wordmark set in light ink.
const flowNodes = [
  { icon: "logos/sentry.svg", width: 28, caption: "flowSdk", monochrome: true },
  { icon: "logos/fastapi-color.svg", width: 29, caption: "flowIngest" },
  { icon: "logos/valkey.svg", width: 80, caption: "flowQueue" },
  { icon: "img/icon.svg", width: 45, caption: "flowProcessing" },
  { icon: "logos/postgresql-color.svg", width: 31, caption: "flowStorage" },
  { icon: "logos/mcp.svg", width: 26, caption: "flowApi", monochrome: true },
] as const;

export function ArchitectureSection() {
  const { assets, t } = useLanding();
  return (
    <section id="how" className="mx-auto max-w-[1200px] px-5 md:px-8 py-20">
      <div className="grid items-center gap-10 md:grid-cols-2">
        <div>
          <h2 className="h-sec metal">{t("ownershipTitle")}</h2>
          <p className="mt-5 max-w-md">{t("ownershipBody")}</p>
          <ul className="mt-6 space-y-2 text-sm">
            <li>{t("ownershipDsn")}</li>
            <li>{t("ownershipStorage")}</li>
            <li>{t("ownershipStack")}</li>
          </ul>
        </div>
        <div className="bento rv">
          <h3 className="text-lg font-medium text-base-content">{t("costTitle")}</h3>
          <svg viewBox="0 0 480 250" className="mt-4 w-full" role="img" aria-label={t("costAlt")}>
            <defs>
              <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ff6b6b" stopOpacity=".25" />
                <stop offset="1" stopColor="#ff6b6b" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g stroke="rgba(255,255,255,.07)">
              <path d="M30 20H460M30 70H460M30 120H460M30 170H460M30 220H460" />
            </g>
            <path className="fadein" d="M30 215C150 205 260 150 450 30V220H30Z" fill="url(#g)" />
            <path className="draw" pathLength="1" d="M30 215C150 205 260 150 450 30" fill="none" stroke="#ff6b6b" strokeWidth="2.5" strokeLinecap="round" />
            <path className="draw" pathLength="1" d="M30 205H450" fill="none" stroke="#65dcff" strokeWidth="2.5" strokeLinecap="round" style={{"filter": "drop-shadow(0 0 6px #008cff)"}} />
            <circle className="fadein" cx="450" cy="30" r="4" fill="#ff6b6b" />
            <circle className="fadein" cx="450" cy="205" r="4" fill="#65dcff" />
            <text x="30" y="242" fill="#80899c" fontSize="11">{t("costAxis")}</text>
            <text x="455" y="22" textAnchor="end" fill="#ff9b9b" fontSize="12">{t("costMetered")}</text>
            <text x="455" y="194" textAnchor="end" fill="#65dcff" fontSize="12">{t("costSelfHosted")}</text>
          </svg>
          <p className="mt-2 text-xs text-base-content/50">{t("costNote")}</p>
        </div>
      </div>
      <div className="mt-20 text-center rv">
        <h2 className="h-sec metal">{t("architectureTitle")}</h2>
        <p className="mx-auto mt-4 max-w-[560px]">{t("architectureBody")}</p>
        <div className="mt-10 overflow-x-auto rounded-box border border-white/10 bg-base-200 p-6">
          <svg viewBox="0 0 980 130" className="min-w-[760px] w-full" role="img" aria-label={t("flowLabel")}>
            {flowNodes.map((node, index) => {
              const x = 10 + index * 160;
              const last = index === flowNodes.length - 1;
              return (
                <g key={node.caption}>
                  {!last && <line className="flow" x1={x + 140} y1="40" x2={x + 160} y2="40" stroke="#65dcff" strokeWidth="2" />}
                  <rect x={x} y="14" width="140" height="52" rx="12" fill="#0b1220" stroke={last ? "#65dcff" : "rgba(120,170,255,.3)"} />
                  <image
                    href={`${assets}${node.icon}`}
                    x={x + (140 - node.width) / 2}
                    y="24"
                    width={node.width}
                    height="32"
                    className={"monochrome" in node ? "flow-logo-light" : undefined}
                  />
                  <text x={x + 70} y="92" textAnchor="middle" fill="#80899c" fontSize="11">{t(node.caption)}</text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </section>
  );
}

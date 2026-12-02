import { useLanding } from "./use-landing";

export function IntegrationsSection() {
  const { assets, t } = useLanding();
  return (
    <section className="mx-auto max-w-[1200px] px-5 md:px-8 py-16 text-center">
      <p className="text-sm text-[#a0a0a0]">{t("integrations")}</p>
      <div className="marq-wrap mt-8 overflow-hidden">
        <ul className="marq flex w-max items-center">
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/sentry.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Sentry SDKs"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/python.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Python"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/javascript.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"JavaScript"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/go.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Go"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/openjdk.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Java"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/postgresql.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"PostgreSQL"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/sqlite.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"SQLite"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/duckdb.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"DuckDB"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/docker.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Docker"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/prometheus.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Prometheus"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/sentry.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Sentry SDKs"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/python.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Python"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/javascript.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"JavaScript"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/go.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Go"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/openjdk.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Java"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/postgresql.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"PostgreSQL"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/sqlite.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"SQLite"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/duckdb.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"DuckDB"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/docker.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Docker"}</span>
          </li>
          <li className="flex items-center gap-2">
            <img className="logo" src={`${assets}logos/prometheus.svg`} alt="" loading="lazy" />
            <span className="text-sm text-base-content/50">{"Prometheus"}</span>
          </li>
        </ul>
      </div>
    </section>
  );
}

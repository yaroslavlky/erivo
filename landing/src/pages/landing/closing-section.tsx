import { useLanding } from "./use-landing";

export function ClosingSection() {
  const { repo, t } = useLanding();
  return (
    <section className="relative overflow-hidden py-28 text-center" style={{"background": "radial-gradient(ellipse at 50% 100%,rgba(7,104,255,.28),transparent 65%)"}}>
      <div className="mx-auto max-w-[760px] px-5">
        <h2 className="h-sec metal">{t("closingTitle")}<br />{t("closingSubtitle")}</h2>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <a className="btn btn-glow rounded-full min-h-11 px-8" href={repo}>{t("githubAction")}</a>
          <a className="btn btn-ghost glass rounded-full min-h-11 px-8" href="#quickstart">{t("quickstartNav")}</a>
        </div>
      </div>
    </section>
  );
}

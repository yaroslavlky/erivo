import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";

import { useApp } from "../app/session";

const SECTIONS = [
  {
    title: "Ошибки",
    items: [
      { to: "/dashboard", label: "Обзор" },
        { to: "/dashboards", label: "Дашборды" },
      { to: "/issues", label: "Issues" },
      { to: "/live", label: "Live" },
      { to: "/transactions", label: "Performance" },
      { to: "/logs", label: "Logs" },
      { to: "/metrics", label: "Metrics" },
      { to: "/replays", label: "Replays" },
      { to: "/profiles", label: "Profiles" },
      { to: "/uptime", label: "Uptime" },
    ],
  },
  {
    title: "Проект",
    items: [
      { to: "/projects", label: "Проекты и ключи" },
      { to: "/releases", label: "Релизы" },
      { to: "/alerts", label: "Алерты" },
    ],
  },
  {
    title: "Аналитика",
    items: [{ to: "/stats", label: "Статистика" }],
  },
  {
    title: "Команда",
    items: [{ to: "/organization", label: "Организация" }],
  },
];

export function Layout() {
  const { me, orgs, org, selectOrg, projects, project, selectProject, sendSample, activeKey, logout } =
    useApp();
  const [sending, setSending] = useState(false);

  async function handleSend() {
    setSending(true);
    try {
      await sendSample();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="drawer lg:drawer-open">
      <input id="nav-drawer" type="checkbox" className="drawer-toggle" />

      <div className="drawer-content flex min-h-screen min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-base-300 bg-base-100/95 px-4 py-3 backdrop-blur">
          <label htmlFor="nav-drawer" className="btn btn-ghost btn-sm lg:hidden" aria-label="Меню">
            <MenuIcon />
          </label>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="hidden text-sm text-base-content/50 sm:inline">Проект</span>
            <select
              className="select select-sm w-auto max-w-64"
              aria-label="Проект"
              value={project?.slug ?? ""}
              disabled={projects.length === 0}
              onChange={(event) => selectProject(event.target.value || null)}
            >
              <option value="">Все проекты</option>
              {projects.map((item) => (
                <option key={item.id} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleSend()}
            disabled={sending || !project || !activeKey}
            title={project && activeKey ? "Отправить тестовое событие" : "Нужен проект с активным ключом"}
          >
            {sending && <span className="loading loading-spinner loading-xs" />}
            Тестовая ошибка
          </button>
        </header>

        <main className="flex-1 px-4 py-6 md:px-8">
          <div className="mx-auto w-full max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>

      <aside className="drawer-side z-40">
        <label htmlFor="nav-drawer" aria-label="Закрыть меню" className="drawer-overlay" />
        <div className="flex min-h-full w-64 flex-col border-r border-base-300 bg-base-200">
          <div className="px-5 pb-4 pt-5">
            <div className="text-lg font-semibold tracking-tight">Errata</div>
            <div className="text-xs text-base-content/50">Учёт ошибок</div>
          </div>

          <div className="px-4 pb-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-base-content/50">Организация</span>
              <select
                className="select select-sm w-full"
                value={org?.slug ?? ""}
                disabled={orgs.length === 0}
                onChange={(event) => selectOrg(event.target.value)}
              >
                {orgs.length === 0 && <option value="">нет организаций</option>}
                {orgs.map((item) => (
                  <option key={item.id} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <nav className="flex-1 overflow-y-auto px-2 pb-4">
            {SECTIONS.map((section) => (
              <div key={section.title} className="mb-4">
                <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-base-content/40">
                  {section.title}
                </div>
                <ul className="menu menu-sm w-full p-0">
                  {section.items.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        className={({ isActive }) => (isActive ? "menu-active font-medium" : "")}
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <div className="border-t border-base-300 p-4">
            <div className="truncate text-sm text-base-content/75">{me.email}</div>
            <button
              type="button"
              className="btn btn-ghost btn-sm mt-2 w-full justify-start px-1"
              onClick={() => void logout()}
            >
              Выйти
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

function MenuIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
    </svg>
  );
}

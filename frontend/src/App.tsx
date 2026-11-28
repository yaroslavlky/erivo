import { lazy, Suspense, useEffect, useState } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";

import { getToken, me as fetchMe, setToken } from "./api";
import { AppProvider } from "./app/session";
import { Layout } from "./components/Layout";
import { Loading } from "./components/ui";
import { AlertsPage } from "./pages/AlertsPage";
import { IssueDetailPage } from "./pages/IssueDetailPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DashboardsPage } from "./pages/DashboardsPage";
import { MetricsPage } from "./pages/MetricsPage";
import { ProfilesPage } from "./pages/ProfilesPage";
import { IssuesPage } from "./pages/IssuesPage";
import { LivePage } from "./pages/LivePage";
import { LogsPage } from "./pages/LogsPage";
import { LoginPage } from "./pages/LoginPage";
import { OrganizationPage } from "./pages/OrganizationPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { ReleasesPage } from "./pages/ReleasesPage";
import { StatsPage } from "./pages/StatsPage";
import { TransactionsPage } from "./pages/TransactionsPage";
import { UptimePage } from "./pages/UptimePage";
import type { Me } from "./types";

const ReplaysPage = lazy(() =>
  import("./pages/ReplaysPage").then((module) => ({ default: module.ReplaysPage })),
);

export default function App() {
  const [user, setUser] = useState<Me | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    async function restore() {
      if (!getToken()) {
        if (active) setChecking(false);
        return;
      }
      try {
        const current = await fetchMe();
        if (active) setUser(current);
      } catch {
        setToken(null);
      } finally {
        if (active) setChecking(false);
      }
    }
    void restore();
    const expired = () => setUser(null);
    window.addEventListener("errata:unauthorized", expired);
    return () => {
      active = false;
      window.removeEventListener("errata:unauthorized", expired);
    };
  }, []);

  if (checking) {
    return <Loading label="Открываем Errata" />;
  }

  if (!user) {
    return <LoginPage onLogin={setUser} />;
  }

  return (
    <HashRouter>
      <AppProvider me={user} onLogout={() => setUser(null)}>
        <Suspense fallback={<Loading />}>
          <Routes>
          <Route element={<Layout />}>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/dashboards" element={<DashboardsPage />} />
            <Route path="/replays" element={<ReplaysPage />} />
            <Route path="/profiles" element={<ProfilesPage />} />
            <Route path="/issues" element={<IssuesPage />} />
            <Route path="/issues/:id" element={<IssueDetailPage />} />
            <Route path="/live" element={<LivePage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/logs" element={<LogsPage />} />
            <Route path="/metrics" element={<MetricsPage />} />
            <Route path="/uptime" element={<UptimePage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/releases" element={<ReleasesPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/organization" element={<OrganizationPage />} />
            <Route path="*" element={<Navigate to="/issues" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </AppProvider>
    </HashRouter>
  );
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  errorMessage,
  listKeys,
  listOrganizations,
  listProjects,
  logout as logoutRequest,
  sendTestError,
} from "../api";
import {
  ConfirmModal,
  Toasts,
  type ConfirmOptions,
  type ToastItem,
  type ToastKind,
} from "../components/ui";
import type { Me, OrganizationSummary, Project, ProjectKey } from "../types";

const ORG_STORAGE = "errata.org";
const PROJECT_STORAGE = "errata.project";

interface AppValue {
  me: Me;
  orgs: OrganizationSummary[];
  org: OrganizationSummary | null;
  selectOrg: (slug: string) => void;
  refreshOrgs: (preferSlug?: string) => Promise<void>;
  projects: Project[];
  project: Project | null;
  selectProject: (slug: string | null) => void;
  refreshProjects: (preferSlug?: string) => Promise<void>;
  activeKey: ProjectKey | null;
  refreshKey: () => Promise<void>;
  dataVersion: number;
  notify: (message: string, kind?: ToastKind) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  sendSample: () => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppValue | null>(null);

export function useApp(): AppValue {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

export function AppProvider({
  me,
  onLogout,
  children,
}: {
  me: Me;
  onLogout: () => void;
  children: ReactNode;
}) {
  const [orgs, setOrgs] = useState<OrganizationSummary[]>([]);
  const [org, setOrg] = useState<OrganizationSummary | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [activeKey, setActiveKey] = useState<ProjectKey | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const toastCounter = useRef(0);

  const notify = useCallback((message: string, kind: ToastKind = "info") => {
    toastCounter.current += 1;
    const id = toastCounter.current;
    setToasts((current) => [...current, { id, kind, message }]);
    window.setTimeout(
      () => setToasts((current) => current.filter((item) => item.id !== id)),
      kind === "error" ? 7000 : 3500,
    );
  }, []);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => setPendingConfirm({ ...options, resolve })),
    [],
  );

  const answerConfirm = useCallback((ok: boolean) => {
    setPendingConfirm((current) => {
      current?.resolve(ok);
      return null;
    });
  }, []);

  const refreshOrgs = useCallback(async (preferSlug?: string) => {
    const list = await listOrganizations();
    setOrgs(list);
    const saved = preferSlug ?? localStorage.getItem(ORG_STORAGE);
    setOrg(
      (previous) =>
        list.find((item) => item.slug === saved) ??
        list.find((item) => item.slug === previous?.slug) ??
        list[0] ??
        null,
    );
  }, []);

  const refreshProjects = useCallback(
    async (preferSlug?: string) => {
      if (!org) {
        setProjects([]);
        setProject(null);
        return;
      }
      const list = await listProjects(org.slug);
      setProjects(list);
      const saved = preferSlug ?? localStorage.getItem(PROJECT_STORAGE);
      setProject(
        (previous) =>
          list.find((item) => item.slug === saved) ??
          list.find((item) => item.id === previous?.id) ??
          list[0] ??
          null,
      );
    },
    [org],
  );

  const refreshKey = useCallback(async () => {
    if (!org || !project) {
      setActiveKey(null);
      return;
    }
    const keys = await listKeys(org.slug, project.slug);
    setActiveKey(keys.find((item) => item.isActive) ?? null);
  }, [org, project]);

  useEffect(() => {
    refreshOrgs().catch((error: unknown) => notify(errorMessage(error), "error"));
  }, [refreshOrgs, notify]);

  useEffect(() => {
    refreshProjects().catch((error: unknown) => notify(errorMessage(error), "error"));
  }, [refreshProjects, notify]);

  useEffect(() => {
    refreshKey().catch((error: unknown) => notify(errorMessage(error), "error"));
  }, [refreshKey, notify]);

  useEffect(() => {
    if (org) localStorage.setItem(ORG_STORAGE, org.slug);
  }, [org]);

  useEffect(() => {
    if (project) localStorage.setItem(PROJECT_STORAGE, project.slug);
  }, [project]);

  const selectOrg = useCallback(
    (slug: string) => setOrg(orgs.find((item) => item.slug === slug) ?? null),
    [orgs],
  );

  const selectProject = useCallback(
    (slug: string | null) =>
      setProject(slug ? (projects.find((item) => item.slug === slug) ?? null) : null),
    [projects],
  );

  const sendSample = useCallback(async () => {
    if (!project || !activeKey) {
      notify("Выберите проект: у него нужен активный ключ", "error");
      return;
    }
    try {
      const result = await sendTestError(project, activeKey);
      notify(`Тестовая ошибка отправлена · ${result.id.slice(0, 8)}`, "success");
      window.setTimeout(() => setDataVersion((value) => value + 1), 1500);
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }, [project, activeKey, notify]);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      // The token may already be invalid; the local session is dropped either way.
    }
    onLogout();
  }, [onLogout]);

  const value = useMemo<AppValue>(
    () => ({
      me,
      orgs,
      org,
      selectOrg,
      refreshOrgs,
      projects,
      project,
      selectProject,
      refreshProjects,
      activeKey,
      refreshKey,
      dataVersion,
      notify,
      confirm,
      sendSample,
      logout,
    }),
    [
      me,
      orgs,
      org,
      selectOrg,
      refreshOrgs,
      projects,
      project,
      selectProject,
      refreshProjects,
      activeKey,
      refreshKey,
      dataVersion,
      notify,
      confirm,
      sendSample,
      logout,
    ],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <Toasts items={toasts} />
      <ConfirmModal state={pendingConfirm} onAnswer={answerConfirm} />
    </AppContext.Provider>
  );
}

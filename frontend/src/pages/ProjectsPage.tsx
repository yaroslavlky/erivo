import { useEffect, useState, type FormEvent } from "react";

import {
  createKey,
  createOwnership,
  createProject,
  deleteDebugFile,
  deleteKey,
  deleteOwnership,
  deleteProject,
  errorMessage,
  listKeys,
  listDebugFiles,
  listMembers,
  listOwnership,
  updateKey,
  uploadDebugFile,
  updateProject,
} from "../api";
import { slugify } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import {
  CopyButton,
  EmptyState,
  Field,
  Loading,
  Modal,
  PageHeader,
  Panel,
  Toggle,
} from "../components/ui";
import type { DebugFile, OwnershipRule, Project, ProjectKey } from "../types";

interface SettingsForm {
  name: string;
  platform: string;
  retention: string;
  active: boolean;
  perHour: string;
  dailyQuota: string;
  monthlyQuota: string;
  spikePerMinute: string;
  repoProvider: string;
  repoUrl: string;
  repoBranch: string;
  scrubEmail: boolean;
  scrubIp: boolean;
  denyKeys: string;
  filterLocalhost: boolean;
  filterNoise: boolean;
  messageGlobs: string;
}

interface KeyForm {
  label: string;
  rateCount: string;
  rateWindow: string;
}

const EMPTY_PROJECT = { name: "", slug: "", platform: "" };
const EMPTY_KEY: KeyForm = { label: "", rateCount: "0", rateWindow: "60" };

function settingsFrom(project: Project): SettingsForm {
  const text = (value: unknown) => (value === undefined || value === null ? "" : String(value));
  const repository =
    project.settings.repository && typeof project.settings.repository === "object"
      ? (project.settings.repository as Record<string, unknown>)
      : {};
  const scrub =
    project.settings.scrub && typeof project.settings.scrub === "object"
      ? (project.settings.scrub as Record<string, unknown>)
      : {};
  const denyKeys = Array.isArray(scrub.deny_keys) ? scrub.deny_keys.join(", ") : "";
  const messageGlobs = Array.isArray(project.settings.message_globs)
    ? project.settings.message_globs.join("\n")
    : "";
  return {
    name: project.name,
    platform: project.platform ?? "",
    retention: text(project.retention_days),
    active: project.is_active,
    perHour: text(project.settings.store_per_issue_hourly),
    dailyQuota: text(project.settings.daily_quota),
    monthlyQuota: text(project.settings.monthly_quota),
    spikePerMinute: text(project.settings.spike_per_minute),
    repoProvider: text(repository.provider),
    repoUrl: text(repository.url),
    repoBranch: text(repository.branch),
    scrubEmail: Boolean(scrub.email),
    scrubIp: Boolean(scrub.ip),
    denyKeys,
    filterLocalhost: Boolean(project.settings.filter_localhost),
    filterNoise: Boolean(project.settings.filter_noise),
    messageGlobs,
  };
}

function applyNumber(target: Record<string, unknown>, key: string, value: string) {
  if (value.trim() === "") delete target[key];
  else target[key] = Number(value);
}

export function ProjectsPage() {
  const { org, projects, project, selectProject, refreshProjects, refreshKey, notify, confirm } =
    useApp();
  const [section, setSection] = useState<"keys" | "settings">("keys");
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_PROJECT);
  const [slugTouched, setSlugTouched] = useState(false);
  const [keyModal, setKeyModal] = useState<{ key: ProjectKey | null } | null>(null);
  const [keyForm, setKeyForm] = useState<KeyForm>(EMPTY_KEY);
  const [settings, setSettings] = useState<SettingsForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [ownershipForm, setOwnershipForm] = useState({
    matcher: "transaction" as OwnershipRule["matcher"],
    pattern: "",
    assignee: "",
  });

  const orgSlug = org?.slug;
  const projectSlug = project?.slug;
  const keys = useQuery(
    orgSlug && projectSlug ? () => listKeys(orgSlug, projectSlug) : null,
    [orgSlug, projectSlug],
  );
  const ownership = useQuery(
    orgSlug && projectSlug ? () => listOwnership(orgSlug, projectSlug) : null,
    [orgSlug, projectSlug],
  );
  const members = useQuery(orgSlug ? () => listMembers(orgSlug) : null, [orgSlug]);
  const debugFiles = useQuery(
    orgSlug && projectSlug ? () => listDebugFiles(orgSlug, projectSlug) : null,
    [orgSlug, projectSlug],
  );

  useEffect(() => {
    if (project) setSettings(settingsFrom(project));
  }, [project]);

  async function handleCreateProject(event: FormEvent) {
    event.preventDefault();
    if (!orgSlug) return;
    setBusy(true);
    try {
      const created = await createProject(orgSlug, {
        name: createForm.name.trim(),
        slug: createForm.slug.trim(),
        platform: createForm.platform.trim() || null,
      });
      notify(`Проект «${created.name}» создан`, "success");
      setCreateOpen(false);
      setCreateForm(EMPTY_PROJECT);
      setSlugTouched(false);
      await refreshProjects(created.slug);
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSettings(event: FormEvent) {
    event.preventDefault();
    if (!orgSlug || !project || !settings) return;
    const merged: Record<string, unknown> = { ...project.settings };
    applyNumber(merged, "store_per_issue_hourly", settings.perHour);
    applyNumber(merged, "daily_quota", settings.dailyQuota);
    applyNumber(merged, "monthly_quota", settings.monthlyQuota);
    applyNumber(merged, "spike_per_minute", settings.spikePerMinute);
    const scrub: Record<string, unknown> = {};
    if (settings.scrubEmail) scrub.email = true;
    if (settings.scrubIp) scrub.ip = true;
    const denyKeys = settings.denyKeys
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (denyKeys.length > 0) scrub.deny_keys = denyKeys;
    if (Object.keys(scrub).length > 0) merged.scrub = scrub;
    else delete merged.scrub;
    merged.filter_localhost = settings.filterLocalhost;
    merged.filter_noise = settings.filterNoise;
    const globs = settings.messageGlobs
      .split("\n")
      .map((value) => value.trim())
      .filter(Boolean);
    if (globs.length > 0) merged.message_globs = globs;
    else delete merged.message_globs;
    if (settings.repoProvider && settings.repoUrl.trim()) {
      merged.repository = {
        provider: settings.repoProvider,
        url: settings.repoUrl.trim(),
        branch: settings.repoBranch.trim() || "main",
      };
    } else {
      delete merged.repository;
    }
    setBusy(true);
    try {
      await updateProject(orgSlug, project.slug, {
        name: settings.name.trim(),
        platform: settings.platform.trim() || null,
        retention_days: settings.retention ? Number(settings.retention) : null,
        is_active: settings.active,
        settings: merged,
      });
      notify("Настройки сохранены", "success");
      await refreshProjects(project.slug);
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function addOwnership() {
    if (!orgSlug || !projectSlug) return;
    const assignee = Number(ownershipForm.assignee);
    if (!ownershipForm.pattern.trim() || !Number.isInteger(assignee) || assignee <= 0) {
      notify("Укажите шаблон и ответственного", "error");
      return;
    }
    try {
      await createOwnership(orgSlug, projectSlug, {
        matcher: ownershipForm.matcher,
        pattern: ownershipForm.pattern.trim(),
        assignee_user_id: assignee,
        is_active: true,
      });
      setOwnershipForm({ ...ownershipForm, pattern: "" });
      ownership.reload();
      notify("Правило назначения добавлено", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function removeOwnership(rule: OwnershipRule) {
    if (!orgSlug || !projectSlug) return;
    try {
      await deleteOwnership(orgSlug, projectSlug, rule.id);
      ownership.reload();
      notify("Правило удалено", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function uploadDif(file: File | undefined) {
    if (!orgSlug || !projectSlug || !file) return;
    try {
      await uploadDebugFile(orgSlug, projectSlug, file);
      debugFiles.reload();
      notify("Debug-файл загружен", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function removeDif(file: DebugFile) {
    if (!orgSlug || !projectSlug) return;
    try {
      await deleteDebugFile(orgSlug, projectSlug, file.id);
      debugFiles.reload();
      notify("Debug-файл удалён", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function handleDeleteProject(target: Project) {
    if (!orgSlug) return;
    const ok = await confirm({
      title: `Удалить проект «${target.name}»?`,
      message: "Вместе с проектом удалятся ключи, правила алертов и все события.",
      confirmLabel: "Удалить проект",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteProject(orgSlug, target.slug);
      notify("Проект удалён", "success");
      await refreshProjects();
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  function openKeyModal(key: ProjectKey | null) {
    setKeyForm(
      key
        ? { label: key.name, rateCount: String(key.rateLimit.count), rateWindow: String(key.rateLimit.window) }
        : EMPTY_KEY,
    );
    setKeyModal({ key });
  }

  async function handleSaveKey(event: FormEvent) {
    event.preventDefault();
    if (!orgSlug || !projectSlug || !keyModal) return;
    const body = {
      label: keyForm.label.trim() || "Default",
      rate_limit_count: Number(keyForm.rateCount) || 0,
      rate_limit_window: Math.max(1, Number(keyForm.rateWindow) || 60),
    };
    setBusy(true);
    try {
      if (keyModal.key) {
        await updateKey(orgSlug, projectSlug, keyModal.key.id, { ...body, is_active: keyModal.key.isActive });
        notify("Ключ обновлён", "success");
      } else {
        await createKey(orgSlug, projectSlug, { ...body, is_active: true });
        notify("Ключ создан", "success");
      }
      setKeyModal(null);
      keys.reload();
      await refreshKey();
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function toggleKey(key: ProjectKey) {
    if (!orgSlug || !projectSlug) return;
    try {
      await updateKey(orgSlug, projectSlug, key.id, {
        label: key.name,
        is_active: !key.isActive,
        rate_limit_count: key.rateLimit.count,
        rate_limit_window: key.rateLimit.window,
      });
      keys.reload();
      await refreshKey();
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function handleDeleteKey(key: ProjectKey) {
    if (!orgSlug || !projectSlug) return;
    const ok = await confirm({
      title: "Удалить ключ?",
      message: "SDK с этим DSN перестанут присылать события.",
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteKey(orgSlug, projectSlug, key.id);
      keys.reload();
      await refreshKey();
      notify("Ключ удалён", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  if (!org) {
    return <EmptyState title="Сначала создайте организацию" description="Организация нужна, чтобы держать проекты. Создать её можно в разделе «Организация»." />;
  }

  return (
    <>
      <PageHeader
        title="Проекты"
        description={`${org.name} · проектов: ${projects.length}`}
        actions={
          <button type="button" className="btn btn-sm" onClick={() => setCreateOpen(true)}>
            Новый проект
          </button>
        }
      />

      {projects.length === 0 ? (
        <EmptyState
          title="Проектов пока нет"
          description="Проект — это источник ошибок: одно приложение или сервис с собственным DSN."
          action={
            <button type="button" className="btn btn-sm" onClick={() => setCreateOpen(true)}>
              Создать первый проект
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((item) => {
            const selected = item.id === project?.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectProject(item.slug)}
                className={`rounded-box border bg-base-200 p-4 text-left transition hover:border-base-content/40 ${
                  selected ? "border-base-content/60" : "border-base-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{item.name}</span>
                  {selected ? (
                    <span className="badge badge-sm">выбран</span>
                  ) : (
                    <span className={`badge badge-sm badge-soft ${item.is_active ? "badge-success" : ""}`}>
                      {item.is_active ? "активен" : "выключен"}
                    </span>
                  )}
                </div>
                <div className="mt-1 font-mono text-xs text-base-content/50">{item.slug}</div>
                <div className="mt-3 flex gap-4 text-xs text-base-content/60">
                  <span>{item.platform ?? "платформа не указана"}</span>
                  <span>задач: {item.issue_counter}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {project && settings && (
        <div className="mt-8 space-y-4">
          <div role="tablist" className="tabs tabs-border">
            <button
              type="button"
              role="tab"
              aria-selected={section === "keys"}
              className={`tab ${section === "keys" ? "tab-active" : ""}`}
              onClick={() => setSection("keys")}
            >
              Ключи (DSN)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === "settings"}
              className={`tab ${section === "settings" ? "tab-active" : ""}`}
              onClick={() => setSection("settings")}
            >
              Настройки
            </button>
          </div>

          {section === "keys" && (
            <Panel
              title={`Ключи проекта ${project.name}`}
              description="DSN нужен SDK, чтобы отправлять события. Выключенный ключ перестаёт принимать данные."
              actions={
                <button type="button" className="btn btn-sm" onClick={() => openKeyModal(null)}>
                  Новый ключ
                </button>
              }
              flush
            >
              {keys.error ? (
                <p className="p-5 text-sm text-error">{keys.error}</p>
              ) : !keys.data ? (
                <Loading />
              ) : keys.data.length === 0 ? (
                <div className="p-5">
                  <EmptyState title="Ключей нет" />
                </div>
              ) : (
                <ul className="divide-y divide-base-300">
                  {keys.data.map((key) => (
                    <li key={key.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{key.name}</span>
                          <span className={`badge badge-sm badge-soft ${key.isActive ? "badge-success" : ""}`}>
                            {key.isActive ? "активен" : "выключен"}
                          </span>
                        </div>
                        <code className="mt-1 block truncate font-mono text-xs text-base-content/70">
                          {key.dsn.public}
                        </code>
                        <div className="mt-1 text-xs text-base-content/50">
                          лимит:{" "}
                          {key.rateLimit.count > 0
                            ? `${key.rateLimit.count} событий за ${key.rateLimit.window} с`
                            : "без ограничения"}
                        </div>
                      </div>
                      <Toggle
                        checked={key.isActive}
                        label=""
                        onChange={() => void toggleKey(key)}
                      />
                      <CopyButton value={key.dsn.public} label="Скопировать DSN" />
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openKeyModal(key)}>
                        Изменить
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm text-error"
                        onClick={() => void handleDeleteKey(key)}
                      >
                        Удалить
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {section === "settings" && (
            <form onSubmit={(event) => void handleSaveSettings(event)} className="space-y-4">
              <Panel title="Основное">
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Название">
                    <input
                      className="input w-full"
                      value={settings.name}
                      onChange={(event) => setSettings({ ...settings, name: event.target.value })}
                      required
                    />
                  </Field>
                  <Field label="Платформа" hint="Например: python, javascript, go">
                    <input
                      className="input w-full"
                      value={settings.platform}
                      onChange={(event) => setSettings({ ...settings, platform: event.target.value })}
                    />
                  </Field>
                  <Field label="Хранить события, дней" hint="Пусто — общий срок из настроек сервера">
                    <input
                      className="input w-full"
                      type="number"
                      min={1}
                      max={3650}
                      value={settings.retention}
                      onChange={(event) => setSettings({ ...settings, retention: event.target.value })}
                    />
                  </Field>
                  <div className="flex items-end">
                    <Toggle
                      checked={settings.active}
                      label="Проект принимает события"
                      onChange={(active) => setSettings({ ...settings, active })}
                    />
                  </div>
                </div>
              </Panel>

              <Panel
                title="Репозиторий"
                description="Нужен, чтобы открывать файлы из стектрейса и показывать suspect commit"
              >
                <div className="grid gap-4 md:grid-cols-3">
                  <Field label="Провайдер">
                    <select
                      className="select w-full"
                      value={settings.repoProvider}
                      onChange={(event) => setSettings({ ...settings, repoProvider: event.target.value })}
                    >
                      <option value="">Не подключён</option>
                      <option value="github">GitHub</option>
                      <option value="gitlab">GitLab</option>
                    </select>
                  </Field>
                  <Field label="URL репозитория" hint="https://github.com/owner/repo">
                    <input
                      className="input w-full font-mono"
                      value={settings.repoUrl}
                      onChange={(event) => setSettings({ ...settings, repoUrl: event.target.value })}
                      placeholder="https://github.com/owner/repo"
                    />
                  </Field>
                  <Field label="Ветка по умолчанию" hint="Если у релиза не задан ref">
                    <input
                      className="input w-full font-mono"
                      value={settings.repoBranch}
                      onChange={(event) => setSettings({ ...settings, repoBranch: event.target.value })}
                      placeholder="main"
                    />
                  </Field>
                </div>
                <p className="mt-3 text-xs text-base-content/50">
                  Для публичных GitHub/GitLab репозиториев автор коммита определяется автоматически.
                  Для приватных нужен токен, его пока нет в настройках.
                </p>
              </Panel>

              <Panel
                title="Приватность и фильтры"
                description="Scrubber применяется до сжатия и записи события в базу."
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <Toggle
                    checked={settings.scrubEmail}
                    label="Удалять email из текста и полей"
                    onChange={(scrubEmail) => setSettings({ ...settings, scrubEmail })}
                  />
                  <Toggle
                    checked={settings.scrubIp}
                    label="Удалять IP-адреса"
                    onChange={(scrubIp) => setSettings({ ...settings, scrubIp })}
                  />
                  <Toggle
                    checked={settings.filterLocalhost}
                    label="Отбрасывать localhost-события"
                    onChange={(filterLocalhost) => setSettings({ ...settings, filterLocalhost })}
                  />
                  <Toggle
                    checked={settings.filterNoise}
                    label="Отбрасывать известный шум браузеров"
                    onChange={(filterNoise) => setSettings({ ...settings, filterNoise })}
                  />
                  <Field
                    label="Дополнительные ключи для маскировки"
                    hint="Через запятую: card_number, passport"
                  >
                    <input
                      className="input w-full font-mono"
                      value={settings.denyKeys}
                      onChange={(event) => setSettings({ ...settings, denyKeys: event.target.value })}
                    />
                  </Field>
                  <Field
                    label="Glob-фильтры сообщений"
                    hint="По одному на строку, например *ResizeObserver loop*"
                  >
                    <textarea
                      className="textarea w-full font-mono"
                      rows={3}
                      value={settings.messageGlobs}
                      onChange={(event) => setSettings({ ...settings, messageGlobs: event.target.value })}
                    />
                  </Field>
                </div>
              </Panel>

              <Panel
                title="Автоназначение"
                description="Первое подходящее правило назначит нового issue на выбранного участника."
              >
                {ownership.data && ownership.data.length > 0 ? (
                  <ul className="mb-4 divide-y divide-base-300">
                    {ownership.data.map((rule) => (
                      <li key={rule.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                        <code className="badge badge-ghost badge-sm">{rule.matcher}</code>
                        <code className="font-mono text-xs">{rule.pattern}</code>
                        <span className="text-base-content/50">→</span>
                        <span>
                          {members.data?.find((member) => member.id === rule.assignee_user_id)?.email ??
                            `user:${rule.assignee_user_id}`}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs ml-auto text-error"
                          onClick={() => void removeOwnership(rule)}
                        >
                          Удалить
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mb-4 text-sm text-base-content/55">Правил пока нет.</p>
                )}
                <div className="grid gap-3 md:grid-cols-[10rem_1fr_14rem_auto]">
                  <select
                    className="select w-full"
                    value={ownershipForm.matcher}
                    onChange={(event) =>
                      setOwnershipForm({
                        ...ownershipForm,
                        matcher: event.target.value as OwnershipRule["matcher"],
                      })
                    }
                  >
                    <option value="transaction">transaction</option>
                    <option value="path">path</option>
                    <option value="culprit">culprit</option>
                    <option value="title">title</option>
                    <option value="tag">tag</option>
                  </select>
                  <input
                    className="input w-full font-mono"
                    placeholder={ownershipForm.matcher === "tag" ? "region:eu" : "/checkout*"}
                    value={ownershipForm.pattern}
                    onChange={(event) => setOwnershipForm({ ...ownershipForm, pattern: event.target.value })}
                  />
                  <select
                    className="select w-full"
                    value={ownershipForm.assignee}
                    onChange={(event) => setOwnershipForm({ ...ownershipForm, assignee: event.target.value })}
                  >
                    <option value="">Ответственный</option>
                    {members.data?.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.email}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-sm" onClick={() => void addOwnership()}>
                    Добавить
                  </button>
                </div>
              </Panel>

              <Panel
                title="Native debug files"
                description="ELF/PDB/Breakpad-файлы для нативной символикации."
              >
                <input
                  type="file"
                  className="file-input file-input-sm w-full"
                  onChange={(event) => {
                    void uploadDif(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
                {debugFiles.data && debugFiles.data.length > 0 ? (
                  <ul className="mt-4 divide-y divide-base-300">
                    {debugFiles.data.map((file) => (
                      <li key={file.id} className="flex flex-wrap items-center gap-2 py-2 text-xs">
                        <code className="font-mono">{file.debug_id}</code>
                        <span className="badge badge-ghost badge-sm">{file.arch}</span>
                        <span className="text-base-content/55">{file.file_format}</span>
                        <span className="text-base-content/55">{file.size} B</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs ml-auto text-error"
                          onClick={() => void removeDif(file)}
                        >
                          Удалить
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-base-content/55">Файлов пока нет.</p>
                )}
              </Panel>

              <Panel title="Лимиты" description="Пустое поле — лимит не задан.">
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Полных событий на задачу в час" hint="Остальные события учитываются только в счётчиках">
                    <input
                      className="input w-full"
                      type="number"
                      min={0}
                      value={settings.perHour}
                      onChange={(event) => setSettings({ ...settings, perHour: event.target.value })}
                    />
                  </Field>
                  <Field label="Квота в день">
                    <input
                      className="input w-full"
                      type="number"
                      min={0}
                      value={settings.dailyQuota}
                      onChange={(event) => setSettings({ ...settings, dailyQuota: event.target.value })}
                    />
                  </Field>
                  <Field label="Квота в месяц">
                    <input
                      className="input w-full"
                      type="number"
                      min={0}
                      value={settings.monthlyQuota}
                      onChange={(event) => setSettings({ ...settings, monthlyQuota: event.target.value })}
                    />
                  </Field>
                  <Field label="Всплеск в минуту">
                    <input
                      className="input w-full"
                      type="number"
                      min={0}
                      value={settings.spikePerMinute}
                      onChange={(event) => setSettings({ ...settings, spikePerMinute: event.target.value })}
                    />
                  </Field>
                </div>
              </Panel>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-error"
                  onClick={() => void handleDeleteProject(project)}
                >
                  Удалить проект
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Сохранить настройки
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <Modal
        open={createOpen}
        title="Новый проект"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setCreateOpen(false)}>
              Отмена
            </button>
            <button type="submit" form="create-project" className="btn btn-primary" disabled={busy}>
              Создать
            </button>
          </>
        }
      >
        <form id="create-project" className="space-y-4" onSubmit={(event) => void handleCreateProject(event)}>
          <Field label="Название">
            <input
              className="input w-full"
              value={createForm.name}
              onChange={(event) => {
                const name = event.target.value;
                setCreateForm((current) => ({
                  ...current,
                  name,
                  slug: slugTouched ? current.slug : slugify(name),
                }));
              }}
              required
            />
          </Field>
          <Field label="Адрес (slug)" hint="Латиница, цифры и дефисы">
            <input
              className="input w-full font-mono"
              value={createForm.slug}
              pattern="[a-z0-9][a-z0-9-]{0,62}"
              onChange={(event) => {
                setSlugTouched(true);
                setCreateForm((current) => ({ ...current, slug: event.target.value }));
              }}
              required
            />
          </Field>
          <Field label="Платформа" hint="Необязательно">
            <input
              className="input w-full"
              value={createForm.platform}
              onChange={(event) => setCreateForm((current) => ({ ...current, platform: event.target.value }))}
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={keyModal !== null}
        title={keyModal?.key ? "Изменить ключ" : "Новый ключ"}
        onClose={() => setKeyModal(null)}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setKeyModal(null)}>
              Отмена
            </button>
            <button type="submit" form="project-key" className="btn btn-primary" disabled={busy}>
              Сохранить
            </button>
          </>
        }
      >
        <form id="project-key" className="space-y-4" onSubmit={(event) => void handleSaveKey(event)}>
          <Field label="Название ключа">
            <input
              className="input w-full"
              value={keyForm.label}
              onChange={(event) => setKeyForm({ ...keyForm, label: event.target.value })}
              placeholder="Default"
            />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Лимит событий" hint="0 — без лимита">
              <input
                className="input w-full"
                type="number"
                min={0}
                value={keyForm.rateCount}
                onChange={(event) => setKeyForm({ ...keyForm, rateCount: event.target.value })}
              />
            </Field>
            <Field label="Окно, секунд">
              <input
                className="input w-full"
                type="number"
                min={1}
                value={keyForm.rateWindow}
                onChange={(event) => setKeyForm({ ...keyForm, rateWindow: event.target.value })}
              />
            </Field>
          </div>
        </form>
      </Modal>
    </>
  );
}

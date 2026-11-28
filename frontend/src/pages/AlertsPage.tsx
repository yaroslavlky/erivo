import { useState, type FormEvent } from "react";

import {
  createRule,
  deleteRule,
  errorMessage,
  listDeliveries,
  listRules,
  testRule,
  updateRule,
} from "../api";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, Field, Loading, Modal, PageHeader, Panel, TimeAgo, Toggle } from "../components/ui";
import type { AlertRule, RuleAction } from "../types";

type ActionType = RuleAction["type"];
type RuleKind = AlertRule["kind"];

interface ActionDraft {
  id: string;
  type: ActionType;
  url: string;
  secret: string;
  token: string;
  chatId: string;
  to: string;
  from: string;
}

interface RuleForm {
  name: string;
  kind: RuleKind;
  level: string;
  environment: string;
  cooldownMinutes: string;
  threshold: string;
  windowMinutes: string;
  metric: string;
  active: boolean;
  actions: ActionDraft[];
}

const KIND_LABELS: Record<RuleKind, { title: string; description: string }> = {
  new_issue: { title: "Новая ошибка", description: "Сработает, когда появилась ошибка, которой раньше не было" },
  regression: { title: "Возврат ошибки", description: "Сработает, когда решённая ошибка появилась снова" },
  event_frequency: { title: "Частота событий", description: "Сработает, когда событий много за короткое время" },
  metric: { title: "Метрика производительности", description: "Сработает при превышении p95/p99, error rate или числа транзакций" },
};

const ACTION_LABELS: Record<ActionType, string> = {
  webhook: "Webhook",
  slack: "Slack",
  telegram: "Telegram",
  email: "Email",
};

function newAction(type: ActionType = "webhook"): ActionDraft {
  return {
    id: crypto.randomUUID(),
    type,
    url: "",
    secret: "",
    token: "",
    chatId: "",
    to: "",
    from: "",
  };
}

function emptyForm(): RuleForm {
  return {
    name: "",
    kind: "new_issue",
    level: "",
    environment: "",
    cooldownMinutes: "30",
    threshold: "10",
    windowMinutes: "5",
    metric: "error_rate",
    active: true,
    actions: [newAction()],
  };
}

function formFromRule(rule: AlertRule): RuleForm {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return {
    name: rule.name,
    kind: rule.kind,
    level: text(rule.filters.level),
    environment: text(rule.filters.environment),
    cooldownMinutes: String(Math.max(1, Math.round(rule.cooldown / 60))),
    threshold: String(rule.threshold),
    windowMinutes: String(rule.window_minutes),
    metric: text(rule.filters.metric) || "error_rate",
    active: rule.is_active,
    actions: rule.actions.map((action) => ({
      ...newAction(action.type),
      to: action.to ?? "",
      from: action.from ?? "",
      chatId: action.chat_id ?? "",
    })),
  };
}

function actionPayload(draft: ActionDraft): RuleAction {
  const missing = (label: string) => new Error(`Заполните поле «${label}» для ${ACTION_LABELS[draft.type]}`);
  switch (draft.type) {
    case "webhook": {
      if (!draft.url.trim()) throw missing("URL");
      return { type: "webhook", url: draft.url.trim(), ...(draft.secret ? { secret: draft.secret } : {}) };
    }
    case "slack": {
      if (!draft.url.trim()) throw missing("Webhook URL");
      return { type: "slack", url: draft.url.trim() };
    }
    case "telegram": {
      if (!draft.token.trim()) throw missing("Токен бота");
      if (!draft.chatId.trim()) throw missing("Chat ID");
      return { type: "telegram", token: draft.token.trim(), chat_id: draft.chatId.trim() };
    }
    case "email": {
      if (!draft.to.trim()) throw missing("Кому");
      return { type: "email", to: draft.to.trim(), ...(draft.from.trim() ? { from: draft.from.trim() } : {}) };
    }
  }
}

function buildBody(form: RuleForm): Record<string, unknown> {
  if (!form.name.trim()) throw new Error("Укажите название правила");
  const cooldown = Math.round(Number(form.cooldownMinutes) * 60);
  if (!Number.isFinite(cooldown) || cooldown < 60 || cooldown > 86400) {
    throw new Error("Пауза между уведомлениями: от 1 до 1440 минут");
  }
  const threshold = Number(form.threshold);
  const windowMinutes = Number(form.windowMinutes);
  if (form.kind === "event_frequency" || form.kind === "metric") {
    if (!Number.isInteger(threshold) || threshold < 1) throw new Error("Порог должен быть целым числом от 1");
    if (!Number.isInteger(windowMinutes) || windowMinutes < 1 || windowMinutes > 120) {
      throw new Error("Окно — от 1 до 120 минут");
    }
  }
  if (form.actions.length === 0) throw new Error("Добавьте хотя бы одно действие");

  const filters: Record<string, string> = {};
  if (form.level) filters.level = form.level;
  if (form.environment.trim()) filters.environment = form.environment.trim();
  if (form.kind === "metric") filters.metric = form.metric;

  return {
    name: form.name.trim(),
    kind: form.kind,
    filters,
    actions: form.actions.map(actionPayload),
    cooldown,
    threshold: form.kind === "event_frequency" || form.kind === "metric" ? threshold : 10,
    window_minutes: form.kind === "event_frequency" || form.kind === "metric" ? windowMinutes : 5,
    is_active: form.active,
  };
}

function summarize(rule: AlertRule): string {
  const parts: string[] = [];
  if (rule.filters.level) parts.push(`уровень ${String(rule.filters.level)}`);
  if (rule.filters.environment) parts.push(`окружение ${String(rule.filters.environment)}`);
  if (rule.kind === "event_frequency") {
    parts.push(`от ${rule.threshold} событий за ${rule.window_minutes} мин`);
  }
  if (rule.kind === "metric") {
    const metric = String(rule.filters.metric ?? "error_rate");
    parts.push(`${metric} ≥ ${rule.threshold} за ${rule.window_minutes} мин`);
  }
  parts.push(`пауза ${Math.round(rule.cooldown / 60)} мин`);
  return parts.join(" · ");
}

export function AlertsPage() {
  const { org, project, notify, confirm } = useApp();
  const orgSlug = org?.slug;
  const projectSlug = project?.slug;
  const rules = useQuery(
    orgSlug && projectSlug ? () => listRules(orgSlug, projectSlug) : null,
    [orgSlug, projectSlug],
  );
  const deliveries = useQuery(
    orgSlug && projectSlug ? () => listDeliveries(orgSlug, projectSlug) : null,
    [orgSlug, projectSlug],
  );
  const [modal, setModal] = useState<{ rule: AlertRule | null } | null>(null);
  const [form, setForm] = useState<RuleForm>(emptyForm());
  const [busy, setBusy] = useState(false);

  if (!org) return <EmptyState title="Сначала создайте организацию" />;
  if (!project) {
    return <EmptyState title="Выберите проект" description="Алерты настраиваются для конкретного проекта." />;
  }

  function open(rule: AlertRule | null) {
    setForm(rule ? formFromRule(rule) : emptyForm());
    setModal({ rule });
  }

  function patch<K extends keyof RuleForm>(key: K, value: RuleForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function patchAction(id: string, changes: Partial<ActionDraft>) {
    setForm((current) => ({
      ...current,
      actions: current.actions.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!orgSlug || !projectSlug || !modal) return;
    let body: Record<string, unknown>;
    try {
      body = buildBody(form);
    } catch (error) {
      notify(errorMessage(error), "error");
      return;
    }
    setBusy(true);
    try {
      if (modal.rule) {
        await updateRule(orgSlug, projectSlug, modal.rule.id, body);
        notify("Правило сохранено", "success");
      } else {
        await createRule(orgSlug, projectSlug, body);
        notify("Правило создано", "success");
      }
      setModal(null);
      rules.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(rule: AlertRule) {
    if (!orgSlug || !projectSlug) return;
    const ok = await confirm({
      title: `Удалить правило «${rule.name}»?`,
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteRule(orgSlug, projectSlug, rule.id);
      notify("Правило удалено", "success");
      rules.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function test(rule: AlertRule) {
    if (!orgSlug || !projectSlug) return;
    try {
      await testRule(orgSlug, projectSlug, rule.id);
      notify("Тестовое уведомление отправлено", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  return (
    <>
      <PageHeader
        title="Алерты"
        description={`${project.name} · правил: ${rules.data?.length ?? 0}`}
        actions={
          <button type="button" className="btn btn-sm" onClick={() => open(null)}>
            Новое правило
          </button>
        }
      />

      {rules.error ? (
        <p className="text-sm text-error">{rules.error}</p>
      ) : !rules.data ? (
        <Loading />
      ) : rules.data.length === 0 ? (
        <EmptyState
          title="Правил пока нет"
          description="Правило отправляет уведомление в Webhook, Slack, Telegram или на email, когда происходит нужное событие."
          action={
            <button type="button" className="btn btn-sm" onClick={() => open(null)}>
              Создать правило
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rules.data.map((rule) => (
            <article key={rule.id} className="rounded-box border border-base-300 bg-base-200 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">{rule.name}</h2>
                  <p className="mt-1 text-sm text-base-content/60">{KIND_LABELS[rule.kind].title}</p>
                </div>
                <span className={`badge badge-soft badge-sm ${rule.is_active ? "badge-success" : ""}`}>
                  {rule.is_active ? "включено" : "выключено"}
                </span>
              </div>
              <p className="mt-3 text-sm text-base-content/70">{summarize(rule)}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {rule.actions.map((action, index) => (
                  <span key={index} className="badge badge-outline badge-sm">
                    {ACTION_LABELS[action.type]}
                  </span>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-sm" onClick={() => void test(rule)}>
                  Проверить
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => open(rule)}>
                  Изменить
                </button>
                <button type="button" className="btn btn-sm btn-ghost text-error" onClick={() => void remove(rule)}>
                  Удалить
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Panel title="История доставок" description="Последние попытки отправки уведомлений">
        {!deliveries.data ? (
          <Loading />
        ) : deliveries.data.length === 0 ? (
          <p className="text-sm text-base-content/55">Доставок пока нет.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Правило</th>
                  <th>Статус</th>
                  <th className="text-right">Попыток</th>
                  <th>Ошибка</th>
                  <th>Когда</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.data.map((delivery) => (
                  <tr key={delivery.id}>
                    <td className="text-xs">{delivery.rule_name ?? "—"}</td>
                    <td>
                      <span className={`badge badge-sm ${delivery.status === "sent" ? "badge-success" : delivery.status === "failed" ? "badge-error" : "badge-ghost"}`}>
                        {delivery.status}
                      </span>
                    </td>
                    <td className="text-right tabular-nums">{delivery.attempts}</td>
                    <td className="max-w-xs truncate text-xs text-error">{delivery.error ?? "—"}</td>
                    <td className="whitespace-nowrap text-xs text-base-content/55">
                      <TimeAgo value={delivery.created_at} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal
        open={modal !== null}
        title={modal?.rule ? "Изменить правило" : "Новое правило"}
        onClose={() => setModal(null)}
        wide
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setModal(null)}>
              Отмена
            </button>
            <button type="submit" form="rule-form" className="btn btn-primary" disabled={busy}>
              {busy && <span className="loading loading-spinner loading-sm" />}
              Сохранить
            </button>
          </>
        }
      >
        <form id="rule-form" className="space-y-6" onSubmit={(event) => void save(event)}>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Название">
              <input className="input w-full" value={form.name} onChange={(event) => patch("name", event.target.value)} required />
            </Field>
            <Field label="Когда срабатывать">
              <select className="select w-full" value={form.kind} onChange={(event) => patch("kind", event.target.value as RuleKind)}>
                {(Object.keys(KIND_LABELS) as RuleKind[]).map((kind) => (
                  <option key={kind} value={kind}>
                    {KIND_LABELS[kind].title}
                  </option>
                ))}
              </select>
              <span className="text-xs text-base-content/50">{KIND_LABELS[form.kind].description}</span>
            </Field>
          </div>

          <fieldset className="space-y-4 rounded-box border border-base-300 p-4">
            <legend className="px-2 text-sm font-medium text-base-content/80">Фильтры</legend>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Минимальный уровень">
                <select className="select w-full" value={form.level} onChange={(event) => patch("level", event.target.value)}>
                  <option value="">Любой</option>
                  <option value="fatal">fatal</option>
                  <option value="error">error</option>
                  <option value="warning">warning</option>
                  <option value="info">info</option>
                </select>
              </Field>
              <Field label="Окружение" hint="Например: production. Пусто — любое">
                <input className="input w-full" value={form.environment} onChange={(event) => patch("environment", event.target.value)} />
              </Field>
            </div>
          </fieldset>

          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Пауза между уведомлениями, минут">
              <input className="input w-full" type="number" min={1} max={1440} value={form.cooldownMinutes} onChange={(event) => patch("cooldownMinutes", event.target.value)} />
            </Field>
            {(form.kind === "event_frequency" || form.kind === "metric") && (
              <>
                <Field label={form.kind === "metric" ? "Порог" : "Порог, событий"}>
                  <input className="input w-full" type="number" min={1} value={form.threshold} onChange={(event) => patch("threshold", event.target.value)} />
                </Field>
                <Field label="Окно, минут">
                  <input className="input w-full" type="number" min={1} max={120} value={form.windowMinutes} onChange={(event) => patch("windowMinutes", event.target.value)} />
                </Field>
              </>
            )}
            {form.kind === "metric" && (
              <Field label="Метрика">
                <select className="select w-full" value={form.metric} onChange={(event) => patch("metric", event.target.value)}>
                  <option value="error_rate">error rate, %</option>
                  <option value="p50_ms">p50, мс</option>
                  <option value="p95_ms">p95, мс</option>
                  <option value="p99_ms">p99, мс</option>
                  <option value="transactions">транзакций</option>
                </select>
              </Field>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-base-content/80">Куда отправлять</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => patch("actions", [...form.actions, newAction()])}
              >
                Добавить
              </button>
            </div>
            {modal?.rule && (
              <p className="text-xs text-base-content/50">
                Адреса и секреты сервер после сохранения не показывает: введите их заново при изменении.
              </p>
            )}
            {form.actions.map((action, index) => (
              <div key={action.id} className="space-y-3 rounded-box border border-base-300 p-4">
                <div className="flex items-center justify-between gap-3">
                  <select
                    className="select select-sm w-auto"
                    aria-label={`Тип действия ${index + 1}`}
                    value={action.type}
                    onChange={(event) => patchAction(action.id, { type: event.target.value as ActionType })}
                  >
                    {(Object.keys(ACTION_LABELS) as ActionType[]).map((type) => (
                      <option key={type} value={type}>
                        {ACTION_LABELS[type]}
                      </option>
                    ))}
                  </select>
                  {form.actions.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm text-error"
                      onClick={() => patch("actions", form.actions.filter((item) => item.id !== action.id))}
                    >
                      Убрать
                    </button>
                  )}
                </div>
                <ActionFields draft={action} onChange={(changes) => patchAction(action.id, changes)} />
              </div>
            ))}
          </div>

          <Toggle checked={form.active} label="Правило включено" onChange={(value) => patch("active", value)} />
        </form>
      </Modal>
    </>
  );
}

function ActionFields({ draft, onChange }: { draft: ActionDraft; onChange: (changes: Partial<ActionDraft>) => void }) {
  switch (draft.type) {
    case "webhook":
      return (
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="URL">
            <input className="input w-full" type="url" value={draft.url} onChange={(event) => onChange({ url: event.target.value })} placeholder="https://example.com/hook" />
          </Field>
          <Field label="Секрет для подписи" hint="Необязательно">
            <input className="input w-full" type="password" value={draft.secret} onChange={(event) => onChange({ secret: event.target.value })} />
          </Field>
        </div>
      );
    case "slack":
      return (
        <Field label="Webhook URL" hint="Ссылка из настроек Slack Incoming Webhooks">
          <input className="input w-full" type="url" value={draft.url} onChange={(event) => onChange({ url: event.target.value })} />
        </Field>
      );
    case "telegram":
      return (
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Токен бота">
            <input className="input w-full" type="password" value={draft.token} onChange={(event) => onChange({ token: event.target.value })} />
          </Field>
          <Field label="Chat ID">
            <input className="input w-full font-mono" value={draft.chatId} onChange={(event) => onChange({ chatId: event.target.value })} />
          </Field>
        </div>
      );
    case "email":
      return (
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Кому">
            <input className="input w-full" type="email" value={draft.to} onChange={(event) => onChange({ to: event.target.value })} />
          </Field>
          <Field label="От кого" hint="Необязательно">
            <input className="input w-full" type="email" value={draft.from} onChange={(event) => onChange({ from: event.target.value })} />
          </Field>
        </div>
      );
  }
}

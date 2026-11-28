import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import {
  addComment,
  deleteComment,
  deleteIssue,
  errorMessage,
  getCommit,
  getEventDetail,
  getIssue,
  getProject,
  listComments,
  listIssueEvents,
  listIssueStats,
  listIssueTags,
  listMembers,
  listReleases,
  listTagValues,
  listUserReports,
  updateIssue,
} from "../api";
import { dateTime, formatCount } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EventView } from "../components/EventView";
import {
  EmptyState,
  ErrorState,
  KeyValues,
  LevelBadge,
  Loading,
  PageHeader,
  Panel,
  Sparkline,
  StatusBadge,
  TimeAgo,
} from "../components/ui";
import type {
  Comment,
  CommitInfo,
  EventDetail,
  EventOut,
  Issue,
  Member,
  RepositoryConfig,
  TagSummary,
  TagValue,
  UserReport,
} from "../types";

interface IssueBundle {
  issue: Issue;
  tags: TagSummary[];
  stats: Array<[number, number]>;
  events: EventOut[];
  latest: EventDetail | null;
  members: Member[];
  repository: RepositoryConfig | null;
  commit: CommitInfo | null;
  comments: Comment[];
  reports: UserReport[];
}

type DetailTab = "overview" | "events" | "tags" | "comments";

async function loadBundle(orgSlug: string, issueId: string): Promise<IssueBundle> {
  const [issue, tags, stats, events, members, comments, reports] = await Promise.all([
    getIssue(orgSlug, issueId),
    listIssueTags(orgSlug, issueId),
    listIssueStats(issueId),
    listIssueEvents(orgSlug, issueId),
    listMembers(orgSlug).catch((): Member[] => []),
    listComments(orgSlug, issueId).catch((): Comment[] => []),
    listUserReports(orgSlug, issueId).catch((): UserReport[] => []),
  ]);
  const latest = events[0] ? await getEventDetail(orgSlug, issueId, events[0].eventID) : null;
  const [project, releases] = await Promise.all([
    getProject(orgSlug, issue.project.slug),
    listReleases(orgSlug),
  ]);
  const releaseVersion = latest?.release ?? issue.lastRelease;
  const release = releaseVersion ? releases.find((item) => item.version === releaseVersion) : undefined;
  const commit =
    release?.ref
      ? await getCommit(orgSlug, issue.project.slug, release.ref).catch(() => null)
      : null;
  return {
    issue,
    tags,
    stats,
    events,
    latest,
    members,
    repository: repositoryOf(project.settings),
    commit,
    comments,
    reports,
  };
}

function repositoryOf(settings: Record<string, unknown>): RepositoryConfig | null {
  const raw = settings.repository;
  if (!raw || typeof raw !== "object") return null;
  const repository = raw as Record<string, unknown>;
  const provider = typeof repository.provider === "string" ? repository.provider : "";
  const url = typeof repository.url === "string" ? repository.url : "";
  const branch = typeof repository.branch === "string" ? repository.branch : undefined;
  if (!provider || !url) return null;
  return { provider, url, branch };
}

export function IssueDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { org, dataVersion, notify, confirm } = useApp();
  const [tab, setTab] = useState<DetailTab>("overview");
  const [picked, setPicked] = useState<EventDetail | null>(null);
  const [pickedTag, setPickedTag] = useState<{ key: string; rows: TagValue[] } | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const orgSlug = org?.slug;
  const bundle = useQuery(
    orgSlug && id ? () => loadBundle(orgSlug, id) : null,
    [orgSlug, id, dataVersion],
  );

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try {
      await action();
      notify(success, "success");
      bundle.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: string, success: string) {
    if (!orgSlug) return;
    await run(() => updateIssue(orgSlug, id, { status }), success);
  }

  async function assign(value: string) {
    if (!orgSlug) return;
    await run(
      () => updateIssue(orgSlug, id, { assignedTo: value }),
      value ? "Исполнитель назначен" : "Исполнитель снят",
    );
  }

  async function remove() {
    if (!orgSlug) return;
    const ok = await confirm({
      title: "Удалить задачу?",
      message: "Задача и все её события будут удалены. Восстановить их будет нельзя.",
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteIssue(orgSlug, id);
      notify("Задача удалена", "success");
      navigate("/issues");
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function openEvent(eventId: string) {
    if (!orgSlug) return;
    try {
      setPicked(await getEventDetail(orgSlug, id, eventId));
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function submitComment(event: FormEvent) {
    event.preventDefault();
    if (!orgSlug || !commentDraft.trim()) return;
    setBusy(true);
    try {
      await addComment(orgSlug, id, commentDraft.trim());
      setCommentDraft("");
      notify("Комментарий добавлен", "success");
      bundle.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function removeComment(comment: Comment) {
    if (!orgSlug) return;
    const ok = await confirm({
      title: "Удалить комментарий?",
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteComment(orgSlug, id, comment.id);
      notify("Комментарий удалён", "success");
      bundle.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function openTag(key: string) {
    if (!orgSlug) return;
    try {
      setPickedTag({ key, rows: await listTagValues(orgSlug, id, key) });
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  if (bundle.error) return <ErrorState message={bundle.error} onRetry={bundle.reload} />;
  const data = bundle.data;
  if (!data) return <Loading />;

  const { issue } = data;
  const assignedValue = issue.assignedTo ? `user:${issue.assignedTo.id}` : "";

  return (
    <>
      <nav className="breadcrumbs mb-3 text-sm text-base-content/55">
        <ul>
          <li>
            <Link to="/issues">Issues</Link>
          </li>
          <li>{issue.shortId}</li>
        </ul>
      </nav>

      <PageHeader
        title={issue.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <LevelBadge level={issue.level} />
            <StatusBadge status={issue.status} />
            <span>{issue.project.name}</span>
            {issue.culprit && <span className="font-mono text-xs">{issue.culprit}</span>}
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="select select-sm w-auto"
              aria-label="Исполнитель"
              value={assignedValue}
              disabled={busy}
              onChange={(event) => void assign(event.target.value)}
            >
              <option value="">Не назначен</option>
              {data.members.map((member) => (
                <option key={member.id} value={`user:${member.id}`}>
                  {member.email}
                </option>
              ))}
            </select>
            {issue.status !== "resolved" && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => void setStatus("resolved", "Задача решена")}
              >
                Решить
              </button>
            )}
            {issue.status !== "ignored" && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                disabled={busy}
                onClick={() => void setStatus("ignored", "Задача игнорируется")}
              >
                Игнорировать
              </button>
            )}
            {issue.status !== "unresolved" && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                disabled={busy}
                onClick={() => void setStatus("unresolved", "Задача снова открыта")}
              >
                Открыть снова
              </button>
            )}
            <button type="button" className="btn btn-sm btn-ghost text-error" onClick={() => void remove()}>
              Удалить
            </button>
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Metric label="Событий" value={formatCount(issue.count)} />
        <Metric label="Пользователей" value={formatCount(issue.userCount)} />
        <Metric label="Впервые" value={<TimeAgo value={issue.firstSeen} />} />
        <Metric label="Последний раз" value={<TimeAgo value={issue.lastSeen} />} />
      </div>

      <div role="tablist" className="tabs tabs-border mb-6">
        <TabButton id="overview" label="Обзор" current={tab} onSelect={setTab} />
        <TabButton id="events" label={`События · ${data.events.length}`} current={tab} onSelect={setTab} />
        <TabButton id="tags" label={`Теги · ${data.tags.length}`} current={tab} onSelect={setTab} />
        <TabButton
          id="comments"
          label={`Комментарии · ${data.comments.length}`}
          current={tab}
          onSelect={setTab}
        />
      </div>

      {tab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Panel title="Последнее событие" description={data.latest ? dateTime(data.latest.dateCreated) : undefined}>
              {data.latest ? (
                <EventView event={data.latest} repository={data.repository} commit={data.commit} />
              ) : (
                <EmptyState title="Событий пока нет" />
              )}
            </Panel>
          </div>
          <div className="space-y-6">
            <Panel title="Частота за 24 часа">
              <Sparkline points={data.stats} full height="h-32" />
            </Panel>
            <Panel title="Детали">
              <KeyValues
                items={[
                  ["Culprit", issue.culprit || "—"],
                  ["Платформа", issue.platform || "—"],
                  ["Первый релиз", issue.firstRelease ?? "—"],
                  ["Последний релиз", issue.lastRelease ?? "—"],
                  ["Исполнитель", issue.assignedTo ? issue.assignedTo.id : "—"],
                ]}
              />
            </Panel>
          </div>
        </div>
      )}

      {tab === "events" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel flush title="События" description="Последние 50">
            {data.events.length === 0 ? (
              <div className="p-5">
                <EmptyState title="Событий нет" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table table-sm">
                  <thead>
                    <tr>
                      <th>Когда</th>
                      <th>Сообщение</th>
                      <th>Релиз</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.events.map((event) => (
                      <tr
                        key={event.eventID}
                        className={picked?.eventID === event.eventID ? "bg-base-300/50" : ""}
                      >
                        <td className="whitespace-nowrap text-xs text-base-content/60">
                          <TimeAgo value={event.dateCreated} />
                        </td>
                        <td className="max-w-xs truncate">{event.message}</td>
                        <td className="text-xs">{event.release ?? "—"}</td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => void openEvent(event.eventID)}
                          >
                            Открыть
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel title="Событие">
            {picked ? (
              <EventView event={picked} repository={data.repository} commit={data.commit} />
            ) : (
              <p className="text-sm text-base-content/55">Выберите событие слева.</p>
            )}
          </Panel>
        </div>
      )}

      {tab === "tags" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel flush title="Теги" description="Нажмите на тег, чтобы увидеть значения">
            {data.tags.length === 0 ? (
              <div className="p-5">
                <EmptyState title="Тегов нет" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table table-sm">
                  <thead>
                    <tr>
                      <th>Тег</th>
                      <th className="text-right">Уникальных</th>
                      <th className="text-right">Всего</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.tags.map((tag) => (
                      <tr key={tag.key} className="cursor-pointer hover:bg-base-300/40" onClick={() => void openTag(tag.key)}>
                        <td className="font-mono">{tag.key}</td>
                        <td className="text-right tabular-nums">{tag.uniqueValues}</td>
                        <td className="text-right tabular-nums">{tag.totalValues}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel title={pickedTag ? `Значения: ${pickedTag.key}` : "Значения"}>
            {!pickedTag ? (
              <p className="text-sm text-base-content/55">Выберите тег слева.</p>
            ) : pickedTag.rows.length === 0 ? (
              <EmptyState title="Значений нет" />
            ) : (
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Значение</th>
                    <th className="text-right">Раз</th>
                    <th>Последний раз</th>
                  </tr>
                </thead>
                <tbody>
                  {pickedTag.rows.map((row) => (
                    <tr key={row.value}>
                      <td className="max-w-xs truncate font-mono text-xs">{row.value}</td>
                      <td className="text-right tabular-nums">{row.timesSeen}</td>
                      <td className="text-xs text-base-content/60">
                        <TimeAgo value={row.lastSeen} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      )}

      {tab === "comments" && (
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <Panel title="Обсуждение">
            <form className="mb-4 flex flex-col gap-2" onSubmit={(event) => void submitComment(event)}>
              <textarea
                className="textarea textarea-bordered w-full"
                rows={3}
                value={commentDraft}
                onChange={(event) => setCommentDraft(event.target.value)}
                placeholder="Напишите комментарий к ошибке"
              />
              <div className="flex justify-end">
                <button
                  className="btn btn-sm btn-primary"
                  type="submit"
                  disabled={busy || !commentDraft.trim()}
                >
                  Отправить
                </button>
              </div>
            </form>
            {data.comments.length === 0 ? (
              <p className="text-sm text-base-content/55">Комментариев пока нет.</p>
            ) : (
              <div className="space-y-3">
                {data.comments.map((comment) => (
                  <div key={comment.id} className="rounded-box border border-base-300 bg-base-100 p-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-base-content/50">
                      <span>
                        {comment.author ?? "неизвестный"} ·{" "}
                        <TimeAgo value={comment.created_at} />
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs text-error"
                        onClick={() => void removeComment(comment)}
                      >
                        Удалить
                      </button>
                    </div>
                    <div className="mt-2 whitespace-pre-wrap text-sm">{comment.body}</div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
          <Panel title={`Обратная связь · ${data.reports.length}`}>
            {data.reports.length === 0 ? (
              <p className="text-sm text-base-content/55">User reports не приходили.</p>
            ) : (
              <div className="space-y-3">
                {data.reports.map((report) => (
                  <div key={report.id} className="rounded-box border border-base-300 bg-base-100 p-3 text-sm">
                    <div className="text-xs text-base-content/50">
                      {report.name ?? "anonymous"}
                      {report.email ? ` · ${report.email}` : ""} ·{" "}
                      <TimeAgo value={report.timestamp} />
                    </div>
                    <div className="mt-1 whitespace-pre-wrap">{report.comments}</div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}

function Metric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-box border border-base-300 bg-base-200 px-4 py-3">
      <div className="text-xs text-base-content/50">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function TabButton({
  id,
  label,
  current,
  onSelect,
}: {
  id: DetailTab;
  label: string;
  current: DetailTab;
  onSelect: (tab: DetailTab) => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={current === id}
      className={`tab ${current === id ? "tab-active" : ""}`}
      onClick={() => onSelect(id)}
    >
      {label}
    </button>
  );
}

import { useState, type FormEvent } from "react";

import {
  acceptInvitation,
  createOrganization,
  deleteMember,
  errorMessage,
  inviteMember,
  listMembers,
  updateMember,
  updateOrganization,
} from "../api";
import { slugify } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { CopyButton, EmptyState, Field, Loading, Modal, PageHeader, Panel } from "../components/ui";

const ROLES = [
  { value: "owner", label: "Владелец" },
  { value: "manager", label: "Менеджер" },
  { value: "member", label: "Участник" },
];

export function OrganizationPage() {
  const { org, orgs, refreshOrgs, me, confirm, notify } = useApp();
  const orgSlug = org?.slug;
  const members = useQuery(orgSlug ? () => listMembers(orgSlug) : null, [orgSlug]);
  const [name, setName] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newOrg, setNewOrg] = useState({ name: "", slug: "" });
  const [slugTouched, setSlugTouched] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState({ email: "", role: "member" });
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [acceptToken, setAcceptToken] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveName(event: FormEvent) {
    event.preventDefault();
    if (!orgSlug || name === null) return;
    setBusy(true);
    try {
      await updateOrganization(orgSlug, { name: name.trim() });
      notify("Название сохранено", "success");
      setName(null);
      await refreshOrgs(orgSlug);
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const created = await createOrganization(newOrg.name.trim(), newOrg.slug.trim());
      notify(`Организация «${created.name}» создана`, "success");
      setCreateOpen(false);
      setNewOrg({ name: "", slug: "" });
      setSlugTouched(false);
      await refreshOrgs(created.slug);
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleInvite(event: FormEvent) {
    event.preventDefault();
    if (!orgSlug) return;
    setBusy(true);
    try {
      const created = await inviteMember(orgSlug, invite.email.trim(), invite.role);
      setInviteToken(created.token);
      setInvite({ email: "", role: "member" });
      notify("Приглашение создано", "success");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(userId: number, role: string) {
    if (!orgSlug) return;
    try {
      await updateMember(orgSlug, userId, role);
      notify("Роль обновлена", "success");
      members.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function removeMember(userId: number, email: string) {
    if (!orgSlug) return;
    const ok = await confirm({
      title: `Удалить ${email} из организации?`,
      message: "Пользователь потеряет доступ к проектам и данным.",
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteMember(orgSlug, userId);
      notify("Участник удалён", "success");
      members.reload();
    } catch (error) {
      notify(errorMessage(error), "error");
    }
  }

  async function handleAccept(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await acceptInvitation(acceptToken.trim());
      notify("Приглашение принято", "success");
      setAcceptToken("");
      await refreshOrgs();
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Организация"
        description="Команда, роли и приглашения"
        actions={
          <button type="button" className="btn btn-sm" onClick={() => setCreateOpen(true)}>
            Новая организация
          </button>
        }
      />

      {!org ? (
        <EmptyState title="Организаций пока нет" description="Создайте первую, чтобы добавлять проекты и участников." />
      ) : (
        <div className="space-y-6">
          <Panel title="Основное">
            {name === null ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-medium">{org.name}</div>
                  <div className="font-mono text-xs text-base-content/50">{org.slug}</div>
                </div>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setName(org.name)}>
                  Переименовать
                </button>
              </div>
            ) : (
              <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => void saveName(event)}>
                <Field label="Название">
                  <input className="input" value={name} onChange={(event) => setName(event.target.value)} required />
                </Field>
                <button type="submit" className="btn btn-sm" disabled={busy}>
                  Сохранить
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setName(null)}>
                  Отмена
                </button>
              </form>
            )}
          </Panel>

          {orgs.length > 1 && (
            <Panel title="Ваши организации" flush>
              <ul className="divide-y divide-base-300">
                {orgs.map((item) => (
                  <li key={item.id} className="flex items-center justify-between px-5 py-3 text-sm">
                    <span>
                      {item.name} <span className="font-mono text-xs text-base-content/50">{item.slug}</span>
                    </span>
                    {item.slug === org.slug && <span className="badge badge-sm">текущая</span>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel
            title="Участники"
            description="Владельца нельзя понизить или удалить"
            actions={
              <button type="button" className="btn btn-sm" onClick={() => setInviteOpen(true)}>
                Пригласить
              </button>
            }
            flush
          >
            {members.error ? (
              <p className="p-5 text-sm text-error">{members.error}</p>
            ) : !members.data ? (
              <Loading />
            ) : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Роль</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {members.data.map((member) => {
                      const isOwner = member.role === "owner";
                      const isSelf = member.email === me.email;
                      return (
                        <tr key={member.id}>
                          <td>
                            {member.email}
                            {isSelf && <span className="ml-2 badge badge-sm badge-ghost">вы</span>}
                          </td>
                          <td>
                            <select
                              className="select select-sm w-auto"
                              aria-label={`Роль ${member.email}`}
                              value={member.role}
                              disabled={isOwner}
                              onChange={(event) => void changeRole(member.id, event.target.value)}
                            >
                              {ROLES.filter((role) => role.value !== "owner" || isOwner).map((role) => (
                                <option key={role.value} value={role.value}>
                                  {role.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="text-right">
                            {!isOwner && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm text-error"
                                onClick={() => void removeMember(member.id, member.email)}
                              >
                                Удалить
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel
            title="Принять приглашение"
            description="Вставьте токен, который прислал владелец организации"
          >
            <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => void handleAccept(event)}>
              <Field label="Токен приглашения">
                <input
                  className="input w-96 max-w-full font-mono"
                  value={acceptToken}
                  onChange={(event) => setAcceptToken(event.target.value)}
                  required
                />
              </Field>
              <button type="submit" className="btn btn-sm" disabled={busy || !acceptToken.trim()}>
                Принять
              </button>
            </form>
          </Panel>
        </div>
      )}

      <Modal
        open={createOpen}
        title="Новая организация"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setCreateOpen(false)}>
              Отмена
            </button>
            <button type="submit" form="create-org" className="btn btn-primary" disabled={busy}>
              Создать
            </button>
          </>
        }
      >
        <form id="create-org" className="space-y-4" onSubmit={(event) => void handleCreate(event)}>
          <Field label="Название">
            <input
              className="input w-full"
              value={newOrg.name}
              onChange={(event) => {
                const value = event.target.value;
                setNewOrg((current) => ({ ...current, name: value, slug: slugTouched ? current.slug : slugify(value) }));
              }}
              required
            />
          </Field>
          <Field label="Адрес (slug)">
            <input
              className="input w-full font-mono"
              value={newOrg.slug}
              pattern="[a-z0-9][a-z0-9-]{0,62}"
              onChange={(event) => {
                setSlugTouched(true);
                setNewOrg((current) => ({ ...current, slug: event.target.value }));
              }}
              required
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={inviteOpen}
        title="Пригласить участника"
        onClose={() => {
          setInviteOpen(false);
          setInviteToken(null);
        }}
        footer={
          inviteToken ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setInviteOpen(false);
                setInviteToken(null);
              }}
            >
              Готово
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setInviteOpen(false)}>
                Отмена
              </button>
              <button type="submit" form="invite-member" className="btn btn-primary" disabled={busy}>
                Создать приглашение
              </button>
            </>
          )
        }
      >
        {inviteToken ? (
          <div className="space-y-3">
            <p className="text-sm text-base-content/70">
              Письма сервер не отправляет. Передайте этот токен пользователю любым способом. Он действует 7 дней.
            </p>
            <div className="flex items-center gap-2 rounded-box bg-base-100 p-3">
              <code className="min-w-0 flex-1 break-all font-mono text-xs">{inviteToken}</code>
              <CopyButton value={inviteToken} />
            </div>
          </div>
        ) : (
          <form id="invite-member" className="space-y-4" onSubmit={(event) => void handleInvite(event)}>
            <Field label="Email">
              <input
                className="input w-full"
                type="email"
                value={invite.email}
                onChange={(event) => setInvite({ ...invite, email: event.target.value })}
                required
              />
            </Field>
            <Field label="Роль">
              <select
                className="select w-full"
                value={invite.role}
                onChange={(event) => setInvite({ ...invite, role: event.target.value })}
              >
                <option value="member">Участник: видит проекты и ошибки</option>
                <option value="manager">Менеджер: может менять проекты и правила</option>
              </select>
            </Field>
          </form>
        )}
      </Modal>
    </>
  );
}

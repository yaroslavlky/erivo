import { useEffect, useState, type FormEvent } from "react";

import {
  createRelease,
  errorMessage,
  listReleaseFiles,
  listReleases,
  updateRelease,
  uploadReleaseFile,
} from "../api";
import { dateTime, fromLocalInput, toLocalInput } from "../app/format";
import { useQuery } from "../app/query";
import { useApp } from "../app/session";
import { EmptyState, Field, Loading, Modal, PageHeader, Panel, TimeAgo, Toggle } from "../components/ui";
import type { Release } from "../types";

export function ReleasesPage() {
  const { org, projects, notify } = useApp();
  const orgSlug = org?.slug;
  const releases = useQuery(orgSlug ? () => listReleases(orgSlug) : null, [orgSlug]);
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const list = releases.data ?? [];
  const selected: Release | null = list.find((item) => item.version === selectedVersion) ?? list[0] ?? null;

  const files = useQuery(
    orgSlug && selected ? () => listReleaseFiles(orgSlug, selected.version) : null,
    [orgSlug, selected?.version],
  );

  if (!org) {
    return <EmptyState title="Сначала создайте организацию" description="Релизы принадлежат организации." />;
  }

  return (
    <>
      <PageHeader
        title="Релизы"
        description="Версии приложения: к ним привязываются ошибки, source maps и debug-файлы."
        actions={
          <button type="button" className="btn btn-sm" onClick={() => setCreateOpen(true)}>
            Новый релиз
          </button>
        }
      />

      {releases.error ? (
        <p className="text-sm text-error">{releases.error}</p>
      ) : !releases.data ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState
          title="Релизов пока нет"
          description="Создайте релиз вручную или загрузите его через sentry-cli."
          action={
            <button type="button" className="btn btn-sm" onClick={() => setCreateOpen(true)}>
              Создать релиз
            </button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
          <Panel flush title="Версии" className="self-start">
            <ul className="menu w-full p-2">
              {list.map((release) => (
                <li key={release.version}>
                  <button
                    type="button"
                    className={selected?.version === release.version ? "menu-active" : ""}
                    onClick={() => setSelectedVersion(release.version)}
                  >
                    <span className="flex min-w-0 flex-col items-start">
                      <span className="truncate font-mono text-sm">{release.version}</span>
                      <span className="text-xs text-base-content/50">
                        <TimeAgo value={release.dateCreated} />
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>

          {selected && (
            <div className="space-y-6">
              <ReleaseDetails
                key={selected.version}
                release={selected}
                onSaved={() => releases.reload()}
              />

              <Panel
                title="Файлы"
                description="Source maps и другие артефакты, привязанные к релизу"
                actions={
                  <button type="button" className="btn btn-sm" onClick={() => setUploadOpen(true)}>
                    Загрузить файл
                  </button>
                }
                flush
              >
                {files.error ? (
                  <p className="p-5 text-sm text-error">{files.error}</p>
                ) : !files.data ? (
                  <Loading />
                ) : files.data.length === 0 ? (
                  <div className="p-5">
                    <EmptyState title="Файлов нет" />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="table table-sm">
                      <thead>
                        <tr>
                          <th>Имя</th>
                          <th>Dist</th>
                          <th>SHA-1</th>
                        </tr>
                      </thead>
                      <tbody>
                        {files.data.map((file) => (
                          <tr key={file.id}>
                            <td className="max-w-xs truncate font-mono text-xs">{file.name}</td>
                            <td className="text-xs">{file.dist || "—"}</td>
                            <td className="font-mono text-xs text-base-content/60">{file.sha1.slice(0, 12)}…</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </div>
          )}
        </div>
      )}

      <CreateReleaseModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        projects={projects.map((item) => ({ slug: item.slug, name: item.name }))}
        busy={busy}
        onSubmit={async (body) => {
          if (!orgSlug) return;
          setBusy(true);
          try {
            const created = await createRelease(orgSlug, body);
            notify(`Релиз ${created.version} создан`, "success");
            setCreateOpen(false);
            setSelectedVersion(created.version);
            releases.reload();
          } catch (error) {
            notify(errorMessage(error), "error");
          } finally {
            setBusy(false);
          }
        }}
      />

      {selected && (
        <UploadModal
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          busy={busy}
          onSubmit={async (input) => {
            if (!orgSlug) return;
            setBusy(true);
            try {
              await uploadReleaseFile(orgSlug, selected.version, input);
              notify("Файл загружен", "success");
              setUploadOpen(false);
              files.reload();
            } catch (error) {
              notify(errorMessage(error), "error");
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </>
  );
}

function ReleaseDetails({ release, onSaved }: { release: Release; onSaved: () => void }) {
  const { org, notify } = useApp();
  const [ref, setRef] = useState(release.ref ?? "");
  const [released, setReleased] = useState(toLocalInput(release.dateReleased));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRef(release.ref ?? "");
    setReleased(toLocalInput(release.dateReleased));
  }, [release]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!org) return;
    setBusy(true);
    try {
      await updateRelease(org.slug, release.version, {
        ref: ref.trim() || null,
        dateReleased: fromLocalInput(released),
      });
      notify("Релиз сохранён", "success");
      onSaved();
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title={release.version}
      description={
        <>
          создан {dateTime(release.dateCreated)} · проекты:{" "}
          {release.projects.map((item) => item.slug).join(", ") || "не привязаны"}
        </>
      }
    >
      <form className="grid items-end gap-4 md:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => void save(event)}>
        <Field label="Коммит или ref">
          <input className="input w-full font-mono" value={ref} onChange={(event) => setRef(event.target.value)} placeholder="например, 3f9c1ab" />
        </Field>
        <Field label="Дата выпуска">
          <input
            className="input w-full"
            type="datetime-local"
            value={released}
            onChange={(event) => setReleased(event.target.value)}
          />
        </Field>
        <button type="submit" className="btn btn-sm" disabled={busy}>
          Сохранить
        </button>
      </form>
    </Panel>
  );
}

function CreateReleaseModal({
  open,
  onClose,
  projects,
  busy,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  projects: Array<{ slug: string; name: string }>;
  busy: boolean;
  onSubmit: (body: { version: string; projects: string[]; ref: string | null; dateReleased: string | null }) => Promise<void>;
}) {
  const [version, setVersion] = useState("");
  const [ref, setRef] = useState("");
  const [released, setReleased] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  function handle(event: FormEvent) {
    event.preventDefault();
    void onSubmit({
      version: version.trim(),
      projects: picked,
      ref: ref.trim() || null,
      dateReleased: fromLocalInput(released),
    }).then(() => {
      setVersion("");
      setRef("");
      setReleased("");
      setPicked([]);
    });
  }

  return (
    <Modal
      open={open}
      title="Новый релиз"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" form="create-release" className="btn btn-primary" disabled={busy}>
            Создать
          </button>
        </>
      }
    >
      <form id="create-release" className="space-y-4" onSubmit={handle}>
        <Field label="Версия" hint="Например: myapp@1.4.0">
          <input className="input w-full font-mono" value={version} onChange={(event) => setVersion(event.target.value)} required />
        </Field>
        <Field label="Коммит или ref">
          <input className="input w-full font-mono" value={ref} onChange={(event) => setRef(event.target.value)} />
        </Field>
        <Field label="Дата выпуска" hint="Необязательно">
          <input className="input w-full" type="datetime-local" value={released} onChange={(event) => setReleased(event.target.value)} />
        </Field>
        <div className="space-y-2">
          <span className="text-sm font-medium text-base-content/80">Проекты</span>
          {projects.length === 0 ? (
            <p className="text-sm text-base-content/50">Проектов пока нет.</p>
          ) : (
            <div className="flex flex-wrap gap-4">
              {projects.map((item) => (
                <Toggle
                  key={item.slug}
                  label={item.name}
                  checked={picked.includes(item.slug)}
                  onChange={(checked) =>
                    setPicked((current) =>
                      checked ? [...current, item.slug] : current.filter((slug) => slug !== item.slug),
                    )
                  }
                />
              ))}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

function UploadModal({
  open,
  onClose,
  busy,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  busy: boolean;
  onSubmit: (input: { file: File; name?: string; dist?: string; headers: string[] }) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [dist, setDist] = useState("");
  const [headers, setHeaders] = useState("");

  function handle(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    void onSubmit({
      file,
      name: name.trim() || undefined,
      dist: dist.trim() || undefined,
      headers: headers.split("\n").map((line) => line.trim()).filter(Boolean),
    });
  }

  return (
    <Modal
      open={open}
      title="Загрузка файла"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" form="upload-release-file" className="btn btn-primary" disabled={busy || !file}>
            Загрузить
          </button>
        </>
      }
    >
      <form id="upload-release-file" className="space-y-4" onSubmit={handle}>
        <Field label="Файл" hint="До 64 МБ">
          <input
            type="file"
            className="file-input w-full"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            required
          />
        </Field>
        <Field label="Имя в релизе" hint="Пусто — имя файла">
          <input className="input w-full font-mono" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Dist" hint="Необязательно, например: web или node">
          <input className="input w-full" value={dist} onChange={(event) => setDist(event.target.value)} />
        </Field>
        <Field label="Заголовки" hint="По одному на строку, например: debug-id: ...">
          <textarea className="textarea w-full font-mono text-sm" rows={3} value={headers} onChange={(event) => setHeaders(event.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

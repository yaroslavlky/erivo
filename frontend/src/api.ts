import type {
  AlertRule,
  CheckIn,
  Comment,
  CreatedProject,
  EventDetail,
  EventOut,
  Invitation,
  Issue,
  IssueUpdate,
  LogRecord,
  IssuedToken,
  LiveBatch,
  Me,
  Member,
  Membership,
  Organization,
  OrganizationSummary,
  Outcome,
  PaginatedIssues,
  Project,
  ProjectKey,
  CommitInfo,
  Release,
  ReleaseFile,
  TagSummary,
  TagValue,
  Dashboard,
  DashboardConfig,
  DashboardWidget,
  DebugFile,
  AlertDelivery,
  IssueView,
  MetricPoint,
  MetricSummary,
  OwnershipRule,
  Profile,
  ProfileSummary,
  ReplayDetail,
  ReplaySummary,
  Transaction,
  TraceDetail,
  TransactionSummary,
  UptimeMonitor,
  UserReport,
} from "./types";

const API_ROOT = "/api/0";
const TOKEN_KEY = "errata_token";

export class ApiError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(status: number, message: string, payload: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (typeof error.payload === "object" && error.payload !== null) {
      const payload = error.payload as { detail?: unknown; code?: unknown };
      if (typeof payload.detail === "string") {
        return `${error.status}: ${payload.detail}`;
      }
    }
    return `${error.status}: ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { data } = await requestWithMeta<T>(path, options);
  return data;
}

export async function requestWithMeta<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{ data: T; response: Response }> {
  const headers = new Headers(options.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }

  const url = path.startsWith("/api/") ? path : `${API_ROOT}${path}`;
  const response = await fetch(url, {
    ...options,
    headers,
    body,
  });
  const text = await response.text();
  const parsed = text ? (JSON.parse(text) as unknown) : undefined;

  if (!response.ok) {
    if (response.status === 401) {
      setToken(null);
      window.dispatchEvent(new Event("errata:unauthorized"));
    }
    throw new ApiError(response.status, response.statusText, parsed);
  }
  return { data: parsed as T, response };
}

export async function login(email: string, password: string): Promise<IssuedToken> {
  return request<IssuedToken>("/auth/login/", {
    method: "POST",
    body: { email, password },
  });
}

export async function logout(): Promise<void> {
  try {
    await request<void>("/auth/logout/", { method: "POST" });
  } finally {
    setToken(null);
  }
}

export async function me(): Promise<Me> {
  return request<Me>("/auth/me/");
}

export async function listOrganizations(): Promise<OrganizationSummary[]> {
  return request<OrganizationSummary[]>("/organizations/");
}

export async function getOrganization(slug: string): Promise<Organization> {
  return request<Organization>(`/organizations/${encodeURIComponent(slug)}/`);
}

export async function createOrganization(name: string, slug: string): Promise<Organization> {
  return request<Organization>("/organizations/", {
    method: "POST",
    body: { name, slug },
  });
}

export async function updateOrganization(
  slug: string,
  body: { name?: string; settings?: Record<string, unknown> },
): Promise<Organization> {
  return request<Organization>(`/organizations/${encodeURIComponent(slug)}/`, {
    method: "PUT",
    body,
  });
}

export async function listDebugFiles(org: string, project: string): Promise<DebugFile[]> {
  return request<DebugFile[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/debug-files/`,
  );
}

export async function uploadDebugFile(
  org: string,
  project: string,
  file: File,
): Promise<DebugFile[]> {
  const form = new FormData();
  form.set("file", file);
  return request<DebugFile[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/debug-files/`,
    { method: "POST", body: form },
  );
}

export async function deleteDebugFile(
  org: string,
  project: string,
  fileId: number,
): Promise<void> {
  await request<void>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/debug-files/${fileId}/`,
    { method: "DELETE" },
  );
}

export async function listOwnership(
  org: string,
  project: string,
): Promise<OwnershipRule[]> {
  return request<OwnershipRule[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/ownership/`,
  );
}

export async function createOwnership(
  org: string,
  project: string,
  body: {
    matcher: OwnershipRule["matcher"];
    pattern: string;
    assignee_user_id: number;
    is_active: boolean;
  },
): Promise<OwnershipRule> {
  return request<OwnershipRule>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/ownership/`,
    { method: "POST", body },
  );
}

export async function deleteOwnership(
  org: string,
  project: string,
  ruleId: number,
): Promise<void> {
  await request<void>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/ownership/${ruleId}/`,
    { method: "DELETE" },
  );
}

export async function listMembers(org: string): Promise<Member[]> {
  return request<Member[]>(`/organizations/${encodeURIComponent(org)}/members/`);
}

export async function inviteMember(
  org: string,
  email: string,
  role: string,
): Promise<Invitation> {
  return request<Invitation>(`/organizations/${encodeURIComponent(org)}/members/`, {
    method: "POST",
    body: { email, role },
  });
}

export async function updateMember(
  org: string,
  userId: number,
  role: string,
): Promise<Membership> {
  return request<Membership>(
    `/organizations/${encodeURIComponent(org)}/members/${userId}/`,
    { method: "PUT", body: { role } },
  );
}

export async function deleteMember(org: string, userId: number): Promise<void> {
  await request<void>(`/organizations/${encodeURIComponent(org)}/members/${userId}/`, {
    method: "DELETE",
  });
}

export async function listProjects(org: string): Promise<Project[]> {
  return request<Project[]>(`/organizations/${encodeURIComponent(org)}/projects/`);
}

export async function getProject(org: string, project: string): Promise<Project> {
  return request<Project>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/`,
  );
}

export async function createProject(
  org: string,
  body: { name: string; slug: string; platform?: string | null },
): Promise<CreatedProject> {
  return request<CreatedProject>(
    `/organizations/${encodeURIComponent(org)}/projects/`,
    { method: "POST", body },
  );
}

export async function updateProject(
  org: string,
  project: string,
  body: Record<string, unknown>,
): Promise<Project> {
  return request<Project>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/`,
    { method: "PUT", body },
  );
}

export async function deleteProject(org: string, project: string): Promise<void> {
  await request<void>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/`,
    { method: "DELETE" },
  );
}

export async function getCommit(
  org: string,
  project: string,
  ref: string,
): Promise<CommitInfo> {
  return request<CommitInfo>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/commits/${encodePath(ref)}/`,
  );
}

export async function listKeys(org: string, project: string): Promise<ProjectKey[]> {
  return request<ProjectKey[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/keys/`,
  );
}

export async function createKey(
  org: string,
  project: string,
  body: { label: string; is_active: boolean; rate_limit_count: number; rate_limit_window: number },
): Promise<ProjectKey> {
  return request<ProjectKey>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/keys/`,
    { method: "POST", body },
  );
}

export async function updateKey(
  org: string,
  project: string,
  keyId: string,
  body: { label: string; is_active: boolean; rate_limit_count: number; rate_limit_window: number },
): Promise<ProjectKey> {
  return request<ProjectKey>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/keys/${keyId}/`,
    { method: "PUT", body },
  );
}

export async function deleteKey(org: string, project: string, keyId: string): Promise<void> {
  await request<void>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/keys/${keyId}/`,
    { method: "DELETE" },
  );
}

export async function listViews(org: string): Promise<IssueView[]> {
  return request<IssueView[]>(`/organizations/${encodeURIComponent(org)}/views/`);
}

export async function createView(
  org: string,
  body: {
    name: string;
    query: string;
    sort: string;
    period: string | null;
    project_slug: string | null;
    shared: boolean;
  },
): Promise<IssueView> {
  return request<IssueView>(`/organizations/${encodeURIComponent(org)}/views/`, {
    method: "POST",
    body,
  });
}

export async function deleteView(org: string, viewId: number): Promise<void> {
  await request<void>(`/organizations/${encodeURIComponent(org)}/views/${viewId}/`, {
    method: "DELETE",
  });
}

export async function listDashboards(org: string): Promise<DashboardConfig[]> {
  return request<DashboardConfig[]>(`/organizations/${encodeURIComponent(org)}/dashboards/`);
}

export async function createDashboard(
  org: string,
  body: { name: string; widgets: DashboardWidget[]; shared: boolean },
): Promise<DashboardConfig> {
  return request<DashboardConfig>(`/organizations/${encodeURIComponent(org)}/dashboards/`, {
    method: "POST",
    body,
  });
}

export async function deleteDashboard(org: string, dashboardId: number): Promise<void> {
  await request<void>(`/organizations/${encodeURIComponent(org)}/dashboards/${dashboardId}/`, {
    method: "DELETE",
  });
}

export async function getDashboard(
  org: string,
  project: string | null,
  period = "24h",
): Promise<Dashboard> {
  const search = new URLSearchParams({ period });
  if (project) search.set("project", project);
  return request<Dashboard>(
    `/organizations/${encodeURIComponent(org)}/dashboard/?${search.toString()}`,
  );
}

export async function listIssues(
  org: string,
  params: {
    query: string;
    project?: string;
    environment?: string;
    statsPeriod?: string;
    sort: string;
    limit: number;
    cursor?: string | null;
  },
): Promise<PaginatedIssues> {
  const search = new URLSearchParams();
  search.set("query", params.query);
  search.set("sort", params.sort);
  search.set("limit", String(params.limit));
  if (params.project) search.append("project", params.project);
  if (params.environment) search.append("environment", params.environment);
  if (params.statsPeriod) search.set("statsPeriod", params.statsPeriod);
  if (params.cursor) search.set("cursor", params.cursor);

  const { data, response } = await requestWithMeta<Issue[]>(
    `/organizations/${encodeURIComponent(org)}/issues/?${search.toString()}`,
  );
  const links = parseLinks(response.headers.get("Link"));
  return {
    issues: data,
    previous: links.previous.cursor,
    next: links.next.cursor,
    hasPrevious: links.previous.results,
    hasNext: links.next.results,
  };
}

export async function getIssue(
  org: string,
  issueId: string,
): Promise<Issue> {
  return request<Issue>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/`,
  );
}

export async function updateIssue(
  org: string,
  issueId: string,
  body: IssueUpdate,
): Promise<Issue> {
  return request<Issue>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/`,
    { method: "PUT", body },
  );
}

export async function listComments(org: string, issueId: string): Promise<Comment[]> {
  return request<Comment[]>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/comments/`,
  );
}

export async function addComment(
  org: string,
  issueId: string,
  body: string,
): Promise<Comment> {
  return request<Comment>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/comments/`,
    { method: "POST", body: { body } },
  );
}

export async function deleteComment(
  org: string,
  issueId: string,
  commentId: number,
): Promise<void> {
  await request<void>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/comments/${commentId}/`,
    { method: "DELETE" },
  );
}

export async function listUserReports(
  org: string,
  issueId: string,
): Promise<UserReport[]> {
  return request<UserReport[]>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/user-reports/`,
  );
}

export async function deleteIssue(org: string, issueId: string): Promise<void> {
  await request<void>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/`,
    { method: "DELETE" },
  );
}

export async function listIssuesBulkUpdate(
  org: string,
  issueIds: string[],
  body: IssueUpdate,
): Promise<Issue[]> {
  const search = new URLSearchParams();
  issueIds.forEach((id) => search.append("id", id));
  return request<Issue[]>(
    `/organizations/${encodeURIComponent(org)}/issues/?${search.toString()}`,
    { method: "PUT", body },
  );
}

export async function mergeIssues(
  org: string,
  target: string,
  sources: string[],
): Promise<Issue> {
  return request<Issue>(`/organizations/${encodeURIComponent(org)}/issues/merge/`, {
    method: "POST",
    body: { target: Number(target), sources: sources.map(Number) },
  });
}

export async function listIssueTags(org: string, issueId: string): Promise<TagSummary[]> {
  return request<TagSummary[]>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/tags/`,
  );
}

export async function listTagValues(
  org: string,
  issueId: string,
  key: string,
): Promise<TagValue[]> {
  return request<TagValue[]>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/tags/${encodeURIComponent(key)}/values/`,
  );
}

export async function listIssueStats(issueId: string): Promise<Array<[number, number]>> {
  return request<Array<[number, number]>>(`/issues/${issueId}/stats/`);
}

export async function acceptInvitation(token: string): Promise<{ accepted: boolean }> {
  return request<{ accepted: boolean }>("/invitations/accept/", {
    method: "POST",
    body: { token },
  });
}

export async function listIssueEvents(org: string, issueId: string): Promise<EventOut[]> {
  return request<EventOut[]>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/events/`,
  );
}

export async function getEventDetail(
  org: string,
  issueId: string,
  eventId: string,
): Promise<EventDetail> {
  return request<EventDetail>(
    `/organizations/${encodeURIComponent(org)}/issues/${issueId}/events/${eventId}/`,
  );
}

export async function listTransactions(
  org: string,
  project: string,
  limit = 100,
): Promise<Transaction[]> {
  return request<Transaction[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/transactions/?limit=${limit}`,
  );
}

export async function getTransactionSummary(
  org: string,
  project: string,
  period = "24h",
  release?: string,
  environment?: string,
): Promise<TransactionSummary> {
  const search = new URLSearchParams({ period });
  if (release) search.set("release", release);
  if (environment) search.set("environment", environment);
  return request<TransactionSummary>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/transactions/summary/?${search.toString()}`,
  );
}

export async function getTrace(
  org: string,
  project: string,
  traceId: string,
): Promise<TraceDetail> {
  return request<TraceDetail>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/traces/${encodeURIComponent(traceId)}/`,
  );
}

export async function getTransaction(
  org: string,
  project: string,
  transactionId: string,
): Promise<Transaction> {
  return request<Transaction>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/transactions/${transactionId}/`,
  );
}

export async function listLogs(
  org: string,
  project: string | null,
  level: string | null = null,
  limit = 100,
  query = "",
  period = "",
): Promise<LogRecord[]> {
  const base = project
    ? `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/logs/`
    : `/organizations/${encodeURIComponent(org)}/logs/`;
  const search = new URLSearchParams({ limit: String(limit) });
  if (level) search.set("level", level);
  if (query.trim()) search.set("query", query.trim());
  if (period) search.set("period", period);
  return request<LogRecord[]>(`${base}?${search.toString()}`);
}

export async function listMetrics(
  org: string,
  project: string,
  period = "24h",
  name?: string,
): Promise<MetricPoint[]> {
  const search = new URLSearchParams({ period, limit: "500" });
  if (name) search.set("name", name);
  return request<MetricPoint[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/metrics/?${search.toString()}`,
  );
}

export async function metricSummary(
  org: string,
  project: string,
  period = "24h",
): Promise<MetricSummary[]> {
  return request<MetricSummary[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/metrics/summary/?period=${period}`,
  );
}

export async function listReplays(org: string, project: string, limit = 50): Promise<ReplaySummary[]> {
  return request<ReplaySummary[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/replays/?limit=${limit}`,
  );
}

export async function getReplay(
  org: string,
  project: string,
  replayId: string,
): Promise<ReplayDetail> {
  return request<ReplayDetail>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/replays/${encodeURIComponent(replayId)}/`,
  );
}

export async function listProfiles(org: string, project: string, limit = 50): Promise<ProfileSummary[]> {
  return request<ProfileSummary[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/profiles/?limit=${limit}`,
  );
}

export async function getProfile(
  org: string,
  project: string,
  profileId: string,
): Promise<Profile> {
  return request<Profile>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/profiles/${encodeURIComponent(profileId)}/`,
  );
}

export async function listUptimeMonitors(
  org: string,
  project: string,
): Promise<UptimeMonitor[]> {
  return request<UptimeMonitor[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/uptime-monitors/`,
  );
}

export async function createUptimeMonitor(
  org: string,
  project: string,
  body: {
    slug: string;
    name: string;
    url: string;
    interval_seconds: number;
    timeout_seconds: number;
    expected_status: number;
    is_active: boolean;
  },
): Promise<UptimeMonitor> {
  return request<UptimeMonitor>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/uptime-monitors/`,
    { method: "POST", body },
  );
}

export async function deleteUptimeMonitor(
  org: string,
  project: string,
  monitorId: number,
): Promise<void> {
  await request<void>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/uptime-monitors/${monitorId}/`,
    { method: "DELETE" },
  );
}

export async function listCheckIns(org: string, limit = 100): Promise<CheckIn[]> {
  return request<CheckIn[]>(
    `/organizations/${encodeURIComponent(org)}/monitors/?limit=${limit}`,
  );
}

export async function listReleases(org: string): Promise<Release[]> {
  return request<Release[]>(`/organizations/${encodeURIComponent(org)}/releases/`);
}

export async function createRelease(
  org: string,
  body: { version: string; projects: string[]; ref?: string | null; dateReleased?: string | null },
): Promise<Release> {
  return request<Release>(`/organizations/${encodeURIComponent(org)}/releases/`, {
    method: "POST",
    body,
  });
}

export async function getRelease(org: string, version: string): Promise<Release> {
  return request<Release>(
    `/organizations/${encodeURIComponent(org)}/releases/${encodePath(version)}/`,
  );
}

export async function updateRelease(
  org: string,
  version: string,
  body: { ref?: string | null; dateReleased?: string | null },
): Promise<Release> {
  return request<Release>(
    `/organizations/${encodeURIComponent(org)}/releases/${encodePath(version)}/`,
    { method: "PUT", body },
  );
}

export async function listReleaseFiles(org: string, version: string): Promise<ReleaseFile[]> {
  return request<ReleaseFile[]>(
    `/organizations/${encodeURIComponent(org)}/releases/${encodePath(version)}/files/`,
  );
}

export async function uploadReleaseFile(
  org: string,
  version: string,
  body: { file: File; name?: string; dist?: string; headers: string[] },
): Promise<ReleaseFile> {
  const form = new FormData();
  form.set("file", body.file);
  if (body.name) form.set("name", body.name);
  if (body.dist) form.set("dist", body.dist);
  body.headers.forEach((header) => form.append("header", header));
  return request<ReleaseFile>(
    `/organizations/${encodeURIComponent(org)}/releases/${encodePath(version)}/files/`,
    { method: "POST", body: form },
  );
}

export async function listDeliveries(org: string, project: string): Promise<AlertDelivery[]> {
  return request<AlertDelivery[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/deliveries/`,
  );
}

export async function listRules(org: string, project: string): Promise<AlertRule[]> {
  return request<AlertRule[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/rules/`,
  );
}

export async function createRule(
  org: string,
  project: string,
  body: Record<string, unknown>,
): Promise<AlertRule> {
  return request<AlertRule>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/rules/`,
    { method: "POST", body },
  );
}

export async function updateRule(
  org: string,
  project: string,
  ruleId: number,
  body: Record<string, unknown>,
): Promise<AlertRule> {
  return request<AlertRule>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/rules/${ruleId}/`,
    { method: "PUT", body },
  );
}

export async function deleteRule(
  org: string,
  project: string,
  ruleId: number,
): Promise<void> {
  await request<void>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/rules/${ruleId}/`,
    { method: "DELETE" },
  );
}

export async function testRule(
  org: string,
  project: string,
  ruleId: number,
): Promise<{ sent: boolean }> {
  return request<{ sent: boolean }>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/rules/${ruleId}/test/`,
    { method: "POST" },
  );
}

export async function organizationStats(org: string): Promise<Outcome[]> {
  return request<Outcome[]>(`/organizations/${encodeURIComponent(org)}/stats/`);
}

export async function projectStats(org: string, project: string): Promise<Outcome[]> {
  return request<Outcome[]>(
    `/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/stats/`,
  );
}

export async function sendTestError(
  project: Project,
  key: ProjectKey,
  kind: "exception" | "message" = "exception",
): Promise<{ id: string }> {
  const eventId = crypto.randomUUID().replaceAll("-", "");
  const event = {
    event_id: eventId,
    timestamp: new Date().toISOString(),
    platform: "javascript",
    release: "demo@1.0.0",
    environment: "demo",
    tags: { demo: "true", source: "react-ui" },
    user: { id: "demo-user", email: "demo@errata.local" },
    sdk: { name: "errata-demo-ui", version: "1.0.0" },
    ...(kind === "message"
      ? { level: "warning", message: "Demo warning: cart total is negative" }
      : {
          level: "error",
          message: "TypeError: Cannot read properties of undefined (reading 'total')",
          exception: {
            values: [
              {
                type: "TypeError",
                value: "Cannot read properties of undefined (reading 'total')",
                stacktrace: {
                  frames: [
                    {
                      filename: "cart.js",
                      function: "checkout",
                      lineno: 42,
                      colno: 13,
                      in_app: true,
                    },
                  ],
                },
              },
            ],
          },
        }),
  };
  const payload = JSON.stringify(event);
  const envelope = [
    JSON.stringify({ event_id: eventId }),
    JSON.stringify({ type: "event", length: new TextEncoder().encode(payload).length }),
    payload,
  ].join("\n");
  const response = await fetch(
    `/api/${project.id}/envelope/?sentry_key=${encodeURIComponent(key.public)}`,
    { method: "POST", body: envelope },
  );
  if (!response.ok) {
    throw new ApiError(response.status, response.statusText, await response.text());
  }
  return (await response.json()) as { id: string };
}

export function openLive(
  org: string,
  onBatch: (batch: LiveBatch) => void,
  onError: (message: string) => void,
  onOpen?: () => void,
): () => void {
  const controller = new AbortController();
  const token = getToken();

  void (async () => {
    try {
      const response = await fetch(`/api/stream/${encodeURIComponent(org)}/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      if (!response.body) {
        throw new Error("stream has no body");
      }
      onOpen?.();
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const data = block
            .split("\n")
            .filter((line) => line.startsWith("data: "))
            .map((line) => line.slice(6))
            .join("\n");
          if (data) {
            onBatch(JSON.parse(data) as LiveBatch);
          }
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        onError(error instanceof Error ? error.message : String(error));
      }
    }
  })();

  return () => controller.abort();
}

function encodePath(value: string): string {
  return value.split("/").map(encodeURIComponent).join("/");
}

function parseLinks(header: string | null): {
  previous: { cursor: string | null; results: boolean };
  next: { cursor: string | null; results: boolean };
} {
  const result = {
    previous: { cursor: null as string | null, results: false },
    next: { cursor: null as string | null, results: false },
  };
  if (!header) return result;
  const pattern = /<[^>]+>;\s*rel="([^"]+)";\s*results="([^"]+)";\s*cursor="([^"]*)"/g;
  for (const match of header.matchAll(pattern)) {
    const relation = match[1];
    const exists = match[2] === "true";
    const cursor = match[3] || null;
    if (relation === "previous") result.previous = { cursor, results: exists };
    if (relation === "next") result.next = { cursor, results: exists };
  }
  return result;
}

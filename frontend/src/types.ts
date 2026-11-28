export interface Me {
  id: number;
  email: string;
  is_superuser: boolean;
  scopes: string[];
}

export interface Organization {
  id: number;
  name: string;
  slug: string;
  settings: Record<string, unknown>;
  role?: string | null;
}

export interface OrganizationSummary {
  id: number;
  name: string;
  slug: string;
}

export interface DebugFile {
  id: number;
  debug_id: string;
  arch: string;
  file_format: string;
  size: number;
}

export interface OwnershipRule {
  id: number;
  project_id: number;
  matcher: "transaction" | "path" | "culprit" | "title" | "tag";
  pattern: string;
  assignee_user_id: number;
  is_active: boolean;
}

export interface Project {
  id: number;
  organization_id: number;
  slug: string;
  name: string;
  platform: string | null;
  issue_counter: number;
  retention_days: number | null;
  settings: Record<string, unknown>;
  is_active: boolean;
  created_at: string;
}

export interface ProjectKey {
  id: string;
  public: string;
  name: string;
  isActive: boolean;
  dsn: { public: string };
  rateLimit: { count: number; window: number };
}

export interface CreatedProject extends Project {
  keys: ProjectKey[];
}

export interface Issue {
  id: string;
  shortId: string;
  title: string;
  culprit: string;
  level: string;
  platform: string;
  type: string;
  metadata: Record<string, unknown>;
  status: "unresolved" | "resolved" | "ignored" | string;
  firstSeen: string;
  lastSeen: string;
  count: string;
  userCount: number;
  firstRelease: string | null;
  lastRelease: string | null;
  assignedTo: { id: string; type: string } | null;
  project: { id: string; slug: string; name: string };
  stats: { "24h": Array<[number, number]> };
}

export interface IssueUpdate {
  status?: Issue["status"];
  assignedTo?: string | null;
}

export interface EventOut {
  id: string;
  eventID: string;
  groupID: string;
  projectID: string;
  dateCreated: string;
  title: string;
  message: string;
  platform: string;
  release: string | null;
  environment: string | null;
}

export type EventDetail = EventOut & Record<string, unknown>;

export interface TagSummary {
  key: string;
  uniqueValues: number;
  totalValues: number;
}

export interface TagValue {
  value: string;
  timesSeen: number;
  firstSeen: string;
  lastSeen: string;
}

export interface Member {
  id: number;
  email: string;
  role: string;
}

export interface Membership {
  organization_id: number;
  user_id: number;
  role: string;
}

export interface Invitation {
  id: number;
  email: string;
  role: string;
  token: string;
}

export interface ReleaseProject {
  id: number;
  slug: string;
  name: string;
}

export interface Release {
  version: string;
  ref: string | null;
  dateCreated: string;
  dateReleased: string | null;
  projects: ReleaseProject[];
}

export interface ReleaseFile {
  id: number;
  name: string;
  sha1: string;
  headers: Record<string, unknown>;
  dist: string;
}

export interface RuleAction {
  type: "email" | "webhook" | "slack" | "telegram";
  url?: string;
  secret?: string;
  token?: string;
  chat_id?: string;
  to?: string;
  from?: string;
}

export interface AlertRule {
  id: number;
  project_id: number;
  name: string;
  kind: "new_issue" | "regression" | "event_frequency" | "metric";
  filters: Record<string, unknown>;
  actions: RuleAction[];
  cooldown: number;
  threshold: number;
  window_minutes: number;
  is_active: boolean;
}

export interface AlertDelivery {
  id: number;
  rule_id: number | null;
  rule_name: string | null;
  status: string;
  attempts: number;
  error: string | null;
  created_at: string;
  payload: Record<string, unknown>;
}

export interface Outcome {
  bucket: string;
  category: string;
  outcome: string;
  reason: string;
  count: number;
}

export interface IssuedToken {
  id: number;
  name: string;
  scopes: string[];
  token: string;
}

export interface PaginatedIssues {
  issues: Issue[];
  previous: string | null;
  next: string | null;
  hasPrevious: boolean;
  hasNext: boolean;
}

export interface LiveBatch {
  type: string;
  issues: Array<Record<string, unknown>>;
}

export interface RepositoryConfig {
  provider: "github" | "gitlab" | string;
  url: string;
  branch?: string;
}

export interface CommitInfo {
  ref: string;
  url: string | null;
  author: string | null;
  message: string | null;
  date: string | null;
}

export interface Transaction {
  id: string;
  project_id: number;
  trace_id: string | null;
  span_id: string | null;
  name: string;
  op: string | null;
  status: string | null;
  startedAt: string;
  durationMs: number | null;
  platform: string | null;
  release: string | null;
  environment: string | null;
  tags: Record<string, unknown>;
  measurements: Record<string, unknown>;
  parentSpanId?: string | null;
  spans?: Array<Record<string, unknown>>;
  payload?: Record<string, unknown>;
}

export interface IssueView {
  id: number;
  name: string;
  query: string;
  sort: string;
  period: string | null;
  project_slug: string | null;
  shared: boolean;
  user_id: number;
}

export interface DashboardWidget {
  type: "issues" | "events" | "transactions" | "p50" | "p95" | "p99" | "logs" | "outcomes" | "metric";
  title: string;
  project_slug: string | null;
  metric_name: string | null;
}

export interface DashboardConfig {
  id: number;
  name: string;
  widgets: DashboardWidget[];
  shared: boolean;
  user_id: number;
}

export interface Dashboard {
  period: string;
  issues: { unresolved: number; resolved: number; ignored: number };
  events: number;
  transactions: {
    count: number;
    p50_ms: number | null;
    p95_ms: number | null;
    p99_ms: number | null;
    error_rate: number;
  };
  logs: number;
  outcomes: Array<{ outcome: string; count: number }>;
}

export interface TransactionSummaryItem {
  name: string;
  count: number;
  p50_ms: number | null;
  p95_ms: number | null;
  p99_ms: number | null;
  error_rate: number;
}

export interface TransactionSummary {
  count: number;
  p50_ms: number | null;
  p95_ms: number | null;
  p99_ms: number | null;
  error_rate: number;
  by_name: TransactionSummaryItem[];
}

export interface TraceDetail {
  trace_id: string;
  transaction_count: number;
  total_duration_ms: number;
  transactions: Transaction[];
}

export interface MetricPoint {
  id: number;
  timestamp: string;
  metric_type: string;
  name: string;
  value: number;
  unit: string | null;
}

export interface MetricSummary {
  name: string;
  type: string;
  unit: string | null;
  count: number;
  sum: number;
  avg: number;
  min: number;
  max: number;
  p50: number;
  p95: number;
}

export interface UptimeMonitor {
  id: number;
  project_id: number;
  slug: string;
  name: string;
  url: string;
  interval_seconds: number;
  timeout_seconds: number;
  expected_status: number;
  is_active: boolean;
  last_checked_at: string | null;
  last_status: string | null;
}

export interface ReplaySummary {
  replay_id: string;
  first_seen: string;
  last_seen: string;
  segment_count: number;
}

export interface ReplayDetail {
  replay_id: string;
  segments: Array<{
    kind: string;
    segment_id: number;
    timestamp: string;
    payload: Record<string, unknown>;
  }>;
}

export interface ProfileSummary {
  id: string;
  transaction_id: string | null;
  timestamp: string;
  platform: string | null;
  release: string | null;
  environment: string | null;
}

export interface Profile extends ProfileSummary {
  payload: Record<string, unknown>;
}

export interface LogRecord {
  id: string;
  project_id: number;
  timestamp: string;
  level: string;
  body: string;
  traceId: string | null;
  spanId: string | null;
  attributes: Record<string, unknown>;
}

export interface CheckIn {
  id: string;
  project_id: number;
  monitorSlug: string;
  status: string;
  durationMs: number | null;
  timestamp: string;
}

export interface UserReport {
  id: string;
  project_id: number;
  eventId: string | null;
  name: string | null;
  email: string | null;
  comments: string;
  timestamp: string;
}

export interface Comment {
  id: number;
  issue_id: number;
  user_id: number | null;
  author: string | null;
  body: string;
  created_at: string;
}

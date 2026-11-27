"""Initial schema."""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None
DDL = """
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE TABLE users(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL, is_active boolean NOT NULL DEFAULT true, is_superuser boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE organizations(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL, slug text UNIQUE NOT NULL, settings jsonb NOT NULL DEFAULT '{}');
CREATE TABLE memberships(organization_id bigint REFERENCES organizations ON DELETE CASCADE, user_id bigint REFERENCES users ON DELETE CASCADE, role text NOT NULL CHECK(role IN ('owner','manager','member')), PRIMARY KEY(organization_id,user_id));
CREATE TABLE invitations(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, organization_id bigint NOT NULL REFERENCES organizations ON DELETE CASCADE, email text NOT NULL, role text NOT NULL CHECK(role IN ('owner','manager','member')), token_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL, UNIQUE(organization_id,email));
CREATE TABLE teams(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, organization_id bigint NOT NULL REFERENCES organizations ON DELETE CASCADE, slug text NOT NULL, name text NOT NULL, UNIQUE(organization_id,slug));
CREATE TABLE team_members(team_id bigint REFERENCES teams ON DELETE CASCADE, user_id bigint REFERENCES users ON DELETE CASCADE, PRIMARY KEY(team_id,user_id));
CREATE TABLE projects(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, organization_id bigint NOT NULL REFERENCES organizations ON DELETE CASCADE, slug text NOT NULL, name text NOT NULL, platform text, issue_counter bigint NOT NULL DEFAULT 0, retention_days int, settings jsonb NOT NULL DEFAULT '{}', is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(organization_id,slug));
CREATE TABLE project_teams(project_id bigint REFERENCES projects ON DELETE CASCADE, team_id bigint REFERENCES teams ON DELETE CASCADE, PRIMARY KEY(project_id,team_id));
CREATE TABLE project_keys(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE, public_key text UNIQUE NOT NULL, label text NOT NULL DEFAULT 'Default', is_active boolean NOT NULL DEFAULT true, rate_limit_count int NOT NULL DEFAULT 0, rate_limit_window int NOT NULL DEFAULT 60);
CREATE TABLE api_tokens(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE, name text NOT NULL, token_hash text UNIQUE NOT NULL, scopes text[] NOT NULL DEFAULT '{}', last_used_at timestamptz, expires_at timestamptz);
CREATE TABLE issues(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE, short_id bigint NOT NULL, title text NOT NULL, culprit text NOT NULL, level text NOT NULL, platform text NOT NULL, type text NOT NULL, metadata jsonb NOT NULL, status text NOT NULL DEFAULT 'unresolved' CHECK(status IN ('unresolved','resolved','ignored')), first_seen timestamptz NOT NULL, last_seen timestamptz NOT NULL, times_seen bigint NOT NULL DEFAULT 0, user_count bigint NOT NULL DEFAULT 0, first_release text, last_release text, resolved_in_release text, assigned_to_user_id bigint REFERENCES users ON DELETE SET NULL, UNIQUE(project_id,short_id));
CREATE INDEX issues_project_status_seen ON issues(project_id,status,last_seen DESC,id DESC);
CREATE INDEX issues_title_trgm ON issues USING gin(title gin_trgm_ops);
CREATE INDEX issues_culprit_trgm ON issues USING gin(culprit gin_trgm_ops);
CREATE TABLE issue_fingerprints(project_id bigint REFERENCES projects ON DELETE CASCADE, hash bytea, issue_id bigint NOT NULL REFERENCES issues ON DELETE CASCADE, PRIMARY KEY(project_id,hash));
CREATE TABLE events(event_id uuid NOT NULL, received_at timestamptz NOT NULL, project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE, issue_id bigint NOT NULL REFERENCES issues ON DELETE CASCADE, timestamp timestamptz NOT NULL, level text NOT NULL, platform text NOT NULL, release text, environment text, transaction text, title text NOT NULL, user_key text, payload bytea NOT NULL, PRIMARY KEY(event_id,received_at)) PARTITION BY RANGE(received_at);
ALTER TABLE events ALTER COLUMN payload SET STORAGE EXTERNAL;
CREATE INDEX events_issue_received ON events(issue_id,received_at DESC);
CREATE TABLE event_receipts(project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,event_id uuid NOT NULL,received_at timestamptz NOT NULL,PRIMARY KEY(project_id,event_id));
CREATE INDEX event_receipts_age ON event_receipts(received_at);
CREATE TABLE issue_tag_values(issue_id bigint REFERENCES issues ON DELETE CASCADE,key text,value text,count bigint NOT NULL,first_seen timestamptz NOT NULL,last_seen timestamptz NOT NULL,PRIMARY KEY(issue_id,key,value));
CREATE INDEX tag_search ON issue_tag_values(key,value,issue_id);
CREATE TABLE issue_stat_buckets(issue_id bigint REFERENCES issues ON DELETE CASCADE,bucket timestamptz,count bigint NOT NULL,PRIMARY KEY(issue_id,bucket));
CREATE TABLE outcomes(project_id bigint NOT NULL,bucket timestamptz,category text,outcome text,reason text,count bigint NOT NULL,PRIMARY KEY(project_id,bucket,category,outcome,reason));
CREATE TABLE releases(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, organization_id bigint NOT NULL REFERENCES organizations ON DELETE CASCADE,version text NOT NULL,date_created timestamptz NOT NULL DEFAULT now(),date_released timestamptz,ref text,UNIQUE(organization_id,version));
CREATE TABLE release_projects(release_id bigint REFERENCES releases ON DELETE CASCADE,project_id bigint REFERENCES projects ON DELETE CASCADE,PRIMARY KEY(release_id,project_id));
CREATE TABLE file_blobs(organization_id bigint REFERENCES organizations ON DELETE CASCADE,sha1 text,size bigint NOT NULL,storage_key text NOT NULL,PRIMARY KEY(organization_id,sha1));
CREATE TABLE release_files(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,organization_id bigint NOT NULL REFERENCES organizations ON DELETE CASCADE,release_id bigint REFERENCES releases ON DELETE CASCADE,debug_id text,name text NOT NULL,dist text NOT NULL DEFAULT '',sha1 text NOT NULL,headers jsonb NOT NULL DEFAULT '{}',FOREIGN KEY(organization_id,sha1) REFERENCES file_blobs,UNIQUE NULLS NOT DISTINCT(organization_id,release_id,debug_id,name,dist));
CREATE INDEX release_files_debug ON release_files(organization_id,debug_id);
CREATE TABLE artifact_bundles(organization_id bigint REFERENCES organizations ON DELETE CASCADE,checksum text,state text NOT NULL,PRIMARY KEY(organization_id,checksum));
CREATE TABLE attachments(project_id bigint REFERENCES projects ON DELETE CASCADE,event_id uuid,stream_id text,name text NOT NULL,storage_key text NOT NULL,size bigint NOT NULL,PRIMARY KEY(project_id,event_id,stream_id));
CREATE TABLE alert_rules(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,name text NOT NULL,kind text NOT NULL,filters jsonb NOT NULL DEFAULT '{}',actions jsonb NOT NULL DEFAULT '[]',cooldown int NOT NULL DEFAULT 1800,threshold int NOT NULL DEFAULT 10,window_minutes int NOT NULL DEFAULT 5,is_active boolean NOT NULL DEFAULT true);
CREATE TABLE notification_outbox(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,issue_id bigint REFERENCES issues ON DELETE CASCADE,kind text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),processed_at timestamptz);
CREATE INDEX notification_pending ON notification_outbox(id) WHERE processed_at IS NULL;
CREATE TABLE alert_deliveries(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,rule_id bigint REFERENCES alert_rules ON DELETE CASCADE,outbox_id bigint REFERENCES notification_outbox ON DELETE CASCADE,action_index int NOT NULL,payload jsonb NOT NULL,status text NOT NULL DEFAULT 'pending',attempts int NOT NULL DEFAULT 0,error text,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(rule_id,outbox_id,action_index));
"""


def upgrade():
    for statement in DDL.split(";"):
        if statement.strip():
            op.execute(statement)
    op.execute(
        """DO $$ DECLARE d date; BEGIN FOR i IN -1..7 LOOP d := (now() AT TIME ZONE 'UTC')::date+i; EXECUTE format('CREATE TABLE IF NOT EXISTS %I PARTITION OF events FOR VALUES FROM (%L) TO (%L)', 'events_'||to_char(d,'YYYYMMDD'),d::text||' 00:00:00+00',(d+1)::text||' 00:00:00+00'); END LOOP; END $$"""
    )


def downgrade():
    op.execute(
        "DROP TABLE alert_deliveries,notification_outbox,alert_rules,attachments,artifact_bundles,release_files,file_blobs,release_projects,releases,outcomes,issue_stat_buckets,issue_tag_values,event_receipts,events,issue_fingerprints,issues,api_tokens,project_keys,project_teams,projects,team_members,teams,invitations,memberships,organizations,users CASCADE"
    )

-- Spreadcraft. Everything here is simulation data: synthetic markets, synthetic traders, simulated money. No card numbers, no real funds.
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------------------------------------------------ identity

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  handle citext NOT NULL UNIQUE CHECK (handle ~ '^[a-z0-9_]{3,24}$'),
  name text NOT NULL DEFAULT '',
  password_hash text NOT NULL,
  email_verified_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','deactivated')),
  deactivated_at timestamptz,
  platform_role text NOT NULL DEFAULT 'member' CHECK (platform_role IN ('member','operator')),
  totp_secret_enc text,
  totp_enabled boolean NOT NULL DEFAULT false,
  email_otp_enabled boolean NOT NULL DEFAULT false,
  org_name text NOT NULL DEFAULT '',
  role_title text NOT NULL DEFAULT '' CHECK (role_title IN ('','student','educator','developer','researcher')),
  default_risk text NOT NULL DEFAULT 'balanced' CHECK (default_risk IN ('cautious','balanced','aggressive')),
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  locale text NOT NULL DEFAULT 'en',
  timezone text NOT NULL DEFAULT 'UTC',
  notif_prefs jsonb NOT NULL DEFAULT '{"run_finished":true,"forked":true,"product":false}',
  onboarding_step int NOT NULL DEFAULT 1,
  onboarding_done boolean NOT NULL DEFAULT false,
  signup_plan text,
  is_system boolean NOT NULL DEFAULT false,
  failed_logins int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_auth_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  mfa_pending boolean NOT NULL DEFAULT false,
  ip text NOT NULL DEFAULT '',
  user_agent text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  absolute_expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX sessions_user ON sessions(user_id) WHERE revoked_at IS NULL;

CREATE TABLE email_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify','reset','otp')),
  token_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);
CREATE INDEX email_tokens_open ON email_tokens(user_id, purpose) WHERE consumed_at IS NULL;
CREATE INDEX email_tokens_hash ON email_tokens(token_hash);

CREATE TABLE recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz
);
CREATE INDEX recovery_codes_user ON recovery_codes(user_id);

CREATE TABLE oauth_accounts (
  provider text NOT NULL CHECK (provider IN ('google','github')),
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject)
);
CREATE INDEX oauth_user ON oauth_accounts(user_id);

-- ------------------------------------------------------------------------------------------------------------ workspaces

CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,48}$'),
  kind text NOT NULL DEFAULT 'personal' CHECK (kind IN ('personal','team')),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  /** Starting simulated bankroll for new runs, in whole dollars. */
  default_bankroll int NOT NULL DEFAULT 1000 CHECK (default_bankroll BETWEEN 10 AND 1000000),
  default_seed bigint NOT NULL DEFAULT 42 CHECK (default_seed BETWEEN 0 AND 2147483647),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE workspace_members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','member','viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX workspace_members_user ON workspace_members(user_id);

-- Monthly meters per workspace. A run costs one run and its compute time; a batch costs its seeds.
CREATE TABLE usage_counters (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  period text NOT NULL CHECK (period ~ '^[0-9]{4}-[0-9]{2}$'),
  runs int NOT NULL DEFAULT 0 CHECK (runs >= 0),
  batch_seeds int NOT NULL DEFAULT 0 CHECK (batch_seeds >= 0),
  compute_ms bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, period)
);

-- ---------------------------------------------------------------------------------------------- simulated billing (per user)

CREATE TABLE subscriptions (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('free','pro','team')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','canceled')),
  period_start timestamptz NOT NULL DEFAULT now(),
  period_end timestamptz NOT NULL DEFAULT now() + interval '30 days',
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  scheduled_plan text CHECK (scheduled_plan IN ('free','pro','team'))
);
CREATE TABLE payment_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  brand text NOT NULL,
  last4 text NOT NULL CHECK (last4 ~ '^[0-9]{4}$'),
  exp_month int NOT NULL CHECK (exp_month BETWEEN 1 AND 12),
  exp_year int NOT NULL,
  holder text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  number text NOT NULL UNIQUE,
  plan text NOT NULL,
  amount_cents int NOT NULL CHECK (amount_cents >= 0),
  status text NOT NULL DEFAULT 'paid',
  description text NOT NULL,
  card_last4 text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------------------------------------- engine and content

CREATE TABLE engine_versions (
  version text PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('active','deprecated','retired')),
  notes text NOT NULL DEFAULT '',
  released_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO engine_versions(version, status, notes) VALUES ('1.0.0', 'active', 'First release: seeded streams, price-time order book, inventory-skew quote rule, integer cash.');

CREATE TABLE scenarios (
  id text PRIMARY KEY CHECK (id ~ '^scn_[0-9A-Z]{26}$'),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  params jsonb NOT NULL,
  params_hash text NOT NULL,
  engine_version text NOT NULL REFERENCES engine_versions(version),
  seed bigint NOT NULL DEFAULT 42 CHECK (seed BETWEEN 0 AND 2147483647),
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','link','public')),
  forked_from text,
  is_sample boolean NOT NULL DEFAULT false,
  version int NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX scenarios_ws ON scenarios(workspace_id, updated_at DESC);

CREATE TABLE strategies (
  id text PRIMARY KEY CHECK (id ~ '^str_[0-9A-Z]{26}$'),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  current_version int NOT NULL DEFAULT 1,
  forked_from text,
  is_sample boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX strategies_ws ON strategies(workspace_id, created_at DESC);

CREATE TABLE strategy_versions (
  id text PRIMARY KEY CHECK (id ~ '^sv_[0-9A-Z]{26}$'),
  strategy_id text NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  version int NOT NULL,
  params jsonb NOT NULL,
  params_hash text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (strategy_id, version)
);
-- Strategy versions are immutable: a change is a new version.
CREATE FUNCTION strategy_versions_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'strategy versions are immutable; save a new version instead' USING ERRCODE = 'check_violation';
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER strategy_versions_no_update BEFORE UPDATE ON strategy_versions FOR EACH ROW EXECUTE FUNCTION strategy_versions_immutable();

-- A run stores its inputs and its summary. The event log is not stored: it is regenerated from the inputs and checked against `hash`.
CREATE TABLE runs (
  id text PRIMARY KEY CHECK (id ~ '^run_[0-9A-Z]{26}$'),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  scenario_id text REFERENCES scenarios(id) ON DELETE SET NULL,
  strategy_version_id text REFERENCES strategy_versions(id) ON DELETE SET NULL,
  scenario_name text NOT NULL,
  strategy_name text NOT NULL,
  scenario_params jsonb NOT NULL,
  strategy_params jsonb NOT NULL,
  seed bigint NOT NULL CHECK (seed BETWEEN 0 AND 2147483647),
  engine_version text NOT NULL REFERENCES engine_versions(version),
  input_hash text NOT NULL,
  status text NOT NULL DEFAULT 'succeeded' CHECK (status IN ('succeeded','failed')),
  summary jsonb NOT NULL,
  series jsonb NOT NULL,
  event_count int NOT NULL,
  hash text NOT NULL,
  compute_ms int NOT NULL DEFAULT 0,
  batch_id text,
  note text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, input_hash)
);
CREATE INDEX runs_ws ON runs(workspace_id, created_at DESC);
CREATE INDEX runs_scenario ON runs(scenario_id);

CREATE TABLE batches (
  id text PRIMARY KEY CHECK (id ~ '^bat_[0-9A-Z]{26}$'),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  scenario_id text REFERENCES scenarios(id) ON DELETE SET NULL,
  scenario_name text NOT NULL,
  strategy_name text NOT NULL,
  scenario_params jsonb NOT NULL,
  strategy_params jsonb NOT NULL,
  engine_version text NOT NULL REFERENCES engine_versions(version),
  first_seed bigint NOT NULL,
  n_seeds int NOT NULL CHECK (n_seeds BETWEEN 1 AND 1000),
  status text NOT NULL DEFAULT 'succeeded' CHECK (status IN ('succeeded','failed')),
  aggregate jsonb NOT NULL,
  compute_ms int NOT NULL DEFAULT 0,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX batches_ws ON batches(workspace_id, created_at DESC);

CREATE TABLE sweeps (
  id text PRIMARY KEY CHECK (id ~ '^swp_[0-9A-Z]{26}$'),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  scenario_id text REFERENCES scenarios(id) ON DELETE SET NULL,
  scenario_name text NOT NULL,
  strategy_name text NOT NULL,
  scenario_params jsonb NOT NULL,
  strategy_params jsonb NOT NULL,
  engine_version text NOT NULL REFERENCES engine_versions(version),
  axes jsonb NOT NULL,
  first_seed bigint NOT NULL,
  seeds_per_cell int NOT NULL CHECK (seeds_per_cell BETWEEN 1 AND 50),
  cells jsonb NOT NULL,
  cells_total int NOT NULL,
  cells_done int NOT NULL,
  status text NOT NULL DEFAULT 'succeeded' CHECK (status IN ('succeeded','failed')),
  compute_ms int NOT NULL DEFAULT 0,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cells_done <= cells_total)
);
CREATE INDEX sweeps_ws ON sweeps(workspace_id, created_at DESC);

CREATE TABLE shares (
  short_id text PRIMARY KEY CHECK (short_id ~ '^[A-Za-z0-9]{10}$'),
  scenario_id text NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  expires_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX shares_scenario ON shares(scenario_id);

CREATE TABLE library_items (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('scenario','strategy')),
  title text NOT NULL,
  blurb text NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  event_type text,
  params jsonb NOT NULL,
  seed bigint NOT NULL DEFAULT 42,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------------------------------------- engagement

CREATE TABLE user_events (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL,
  ref text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, workspace_id, kind, ref)
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  href text,
  dedupe text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications(user_id, created_at DESC);
CREATE UNIQUE INDEX notifications_dedupe ON notifications(user_id, dedupe) WHERE dedupe IS NOT NULL;

CREATE TABLE threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'support' CHECK (kind IN ('support')),
  subject text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  author text NOT NULL CHECK (author IN ('user','support')),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------------------------------ keys, audit, plumbing

CREATE TABLE api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  prefix text NOT NULL UNIQUE CHECK (prefix ~ '^[0-9a-f]{8}$'),
  key_hash text NOT NULL,
  scopes text[] NOT NULL CHECK (scopes <@ ARRAY['read','run','write']::text[] AND cardinality(scopes) >= 1),
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_keys_user ON api_keys(user_id);
CREATE TABLE api_requests (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  api_key_id uuid REFERENCES api_keys(id) ON DELETE SET NULL,
  method text NOT NULL,
  route text NOT NULL,
  status int NOT NULL,
  latency_ms int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_requests_user_day ON api_requests(user_id, created_at DESC);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  scope text NOT NULL,
  actor_type text NOT NULL CHECK (actor_type IN ('user','api_key','system')),
  actor_id text NOT NULL,
  actor_label text NOT NULL,
  action text NOT NULL,
  target text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}',
  ip text NOT NULL DEFAULT '',
  prev_hash char(64) NOT NULL,
  hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_scope ON audit_log(scope, id DESC);
CREATE INDEX audit_actor ON audit_log(actor_id, id DESC);

-- Simulated mail: messages land here and never leave the database.
CREATE TABLE dev_mail (
  id bigserial PRIMARY KEY,
  to_email text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  link text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX dev_mail_to ON dev_mail(to_email, created_at DESC);

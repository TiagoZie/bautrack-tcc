CREATE EXTENSION IF NOT EXISTS pgcrypto;


DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'site_manager');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;



CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,

  role user_role NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workers (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

 name TEXT NOT NULL,

 worker_type TEXT NOT NULL DEFAULT 'mason'
 CHECK(worker_type IN ('mason','helper')),

 supervisor_worker_id UUID REFERENCES workers(id)
 ON DELETE SET NULL,

  phone_encrypted TEXT,
  phone_hash TEXT UNIQUE,
 phone_last4 TEXT,
 whatsapp_id TEXT,

 whatsapp_enabled BOOLEAN DEFAULT FALSE,

 created_by UUID REFERENCES users(id)
 ON DELETE SET NULL,

 created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  name TEXT NOT NULL UNIQUE,

  created_by UUID REFERENCES users(id)
    ON DELETE SET NULL,

  created_at TIMESTAMPTZ DEFAULT now()
);



CREATE TABLE IF NOT EXISTS team_members (
  team_id UUID REFERENCES teams(id)
    ON DELETE CASCADE,

  worker_id UUID REFERENCES workers(id)
    ON DELETE CASCADE,

  created_at TIMESTAMPTZ DEFAULT now(),

  PRIMARY KEY(team_id, worker_id)
);



CREATE TABLE IF NOT EXISTS works (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  name TEXT NOT NULL,

  address TEXT,

  city TEXT NOT NULL DEFAULT 'São João do Triunfo',

  manager_id UUID REFERENCES users(id)
    ON DELETE SET NULL,

  stage TEXT NOT NULL DEFAULT 'planejamento',

  progress INTEGER NOT NULL DEFAULT 0
    CHECK(progress >=0 AND progress <=100),

  deadline DATE,

  budget_cents INTEGER NOT NULL DEFAULT 0,

  mason_monthly_salary_cents INTEGER NOT NULL DEFAULT 500000,

  helper_monthly_salary_cents INTEGER NOT NULL DEFAULT 160000,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);



CREATE TABLE IF NOT EXISTS work_teams (
  work_id UUID REFERENCES works(id)
    ON DELETE CASCADE,

  team_id UUID REFERENCES teams(id)
    ON DELETE CASCADE,

  created_at TIMESTAMPTZ DEFAULT now(),

  PRIMARY KEY(work_id, team_id)
);

CREATE TABLE IF NOT EXISTS work_links (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  work_id UUID NOT NULL REFERENCES works(id)
    ON DELETE CASCADE,

  link_type TEXT NOT NULL
    CHECK(link_type IN ('project', 'contract')),

  label TEXT NOT NULL,

  url TEXT NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);



CREATE TABLE IF NOT EXISTS worker_qr_codes (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  code TEXT UNIQUE NOT NULL,

  worker_id UUID NOT NULL UNIQUE REFERENCES workers(id)
    ON DELETE CASCADE,

  created_by UUID REFERENCES users(id)
    ON DELETE SET NULL,

  revoked_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);



CREATE TABLE IF NOT EXISTS crew_access_codes (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  code TEXT UNIQUE NOT NULL,

  work_id UUID NOT NULL REFERENCES works(id)
    ON DELETE CASCADE,

  created_by UUID NOT NULL REFERENCES users(id)
    ON DELETE CASCADE,

  crew_label TEXT NOT NULL,

  expires_at TIMESTAMPTZ NOT NULL,

  used_at TIMESTAMPTZ,

  revoked_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);



CREATE TABLE IF NOT EXISTS worker_sessions (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  access_code_id UUID REFERENCES crew_access_codes(id)
    ON DELETE CASCADE,

  worker_id UUID REFERENCES workers(id)
    ON DELETE SET NULL,

  worker_name TEXT NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);



CREATE TABLE IF NOT EXISTS daily_goals (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  work_id UUID NOT NULL REFERENCES works(id)
    ON DELETE CASCADE,

  team_id UUID NOT NULL REFERENCES teams(id)
    ON DELETE RESTRICT,

  created_by UUID REFERENCES users(id)
    ON DELETE SET NULL,

  title TEXT NOT NULL,

  description TEXT,

  target_date DATE NOT NULL DEFAULT CURRENT_DATE,

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','completed','delayed','failed')),

  status_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS work_progress_snapshots (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  work_id UUID NOT NULL REFERENCES works(id)
    ON DELETE CASCADE,

  snapshot_date DATE NOT NULL DEFAULT CURRENT_DATE,

  progress INTEGER NOT NULL CHECK(progress >= 0 AND progress <= 100),

  expected_progress INTEGER NOT NULL CHECK(expected_progress >= 0 AND expected_progress <= 100),

  completed_goals INTEGER NOT NULL DEFAULT 0,

  due_goals INTEGER NOT NULL DEFAULT 0,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(work_id, snapshot_date)
);



CREATE TABLE IF NOT EXISTS progress_photos (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  daily_goal_id UUID NOT NULL REFERENCES daily_goals(id)
    ON DELETE CASCADE,

  worker_session_id UUID REFERENCES worker_sessions(id)
    ON DELETE SET NULL,

  photo_url TEXT NOT NULL,

  note TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);



CREATE TABLE IF NOT EXISTS expenses (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  work_id UUID NOT NULL REFERENCES works(id)
    ON DELETE CASCADE,

  description TEXT NOT NULL,

  category TEXT NOT NULL,

  amount_cents INTEGER NOT NULL
    CHECK(amount_cents >=0),

  spent_at DATE NOT NULL DEFAULT CURRENT_DATE,

  created_by UUID REFERENCES users(id)
    ON DELETE SET NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);



CREATE TABLE IF NOT EXISTS whatsapp_messages (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  provider_message_id TEXT UNIQUE,

  phone_number TEXT,

  contact_name TEXT,

  message_type TEXT DEFAULT 'unknown',

  body TEXT,

  media_id TEXT,

  media_mime_type TEXT,

  media_caption TEXT,

  received_at TIMESTAMPTZ DEFAULT now(),

  raw_payload JSONB DEFAULT '{}'::jsonb
);



CREATE TABLE IF NOT EXISTS whatsapp_sends (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  daily_goal_id UUID NOT NULL REFERENCES daily_goals(id)
    ON DELETE CASCADE,

  worker_id UUID NOT NULL REFERENCES workers(id)
    ON DELETE CASCADE,

  phone_number TEXT,

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','sent','failed')),

  provider_message_id TEXT,

  error_message TEXT,

  sent_at TIMESTAMPTZ,

  reminder_sent_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS whatsapp_goal_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_goal_id UUID NOT NULL REFERENCES daily_goals(id) ON DELETE CASCADE,
  worker_id UUID NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  response_code SMALLINT NOT NULL CHECK(response_code IN (0, 1, 2)),
  media_id TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(daily_goal_id, worker_id)
);



CREATE TABLE IF NOT EXISTS weather_observations (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  work_id UUID NOT NULL REFERENCES works(id)
    ON DELETE CASCADE,

  observed_at DATE NOT NULL,

  rain_mm NUMERIC(8,2) DEFAULT 0,

  condition TEXT NOT NULL,

  delay_impact TEXT DEFAULT 'low',

  created_at TIMESTAMPTZ DEFAULT now()
);



CREATE TABLE IF NOT EXISTS material_price_checks (

  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  material_name TEXT NOT NULL,

  supplier_name TEXT NOT NULL,

  market_price_cents INTEGER NOT NULL,

  paid_price_cents INTEGER NOT NULL,

  source_url TEXT,

  checked_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE whatsapp_goal_responses ALTER COLUMN response_code DROP NOT NULL;
ALTER TABLE whatsapp_goal_responses DROP CONSTRAINT IF EXISTS whatsapp_goal_responses_response_code_check;
ALTER TABLE whatsapp_goal_responses ADD CONSTRAINT whatsapp_goal_responses_response_code_check
  CHECK (response_code IN (1, 2, 3));

ALTER TABLE daily_goals DROP CONSTRAINT IF EXISTS daily_goals_status_check;
ALTER TABLE daily_goals ADD CONSTRAINT daily_goals_status_check
  CHECK (status IN ('pending', 'completed', 'delayed', 'failed', 'under_review'));


CREATE INDEX IF NOT EXISTS workers_phone_idx
ON workers(phone_last4);

CREATE INDEX IF NOT EXISTS workers_phone_hash_idx
ON workers(phone_hash);


CREATE INDEX IF NOT EXISTS team_members_worker_idx
ON team_members(worker_id);


CREATE INDEX IF NOT EXISTS team_members_team_idx
ON team_members(team_id);


CREATE INDEX IF NOT EXISTS work_teams_work_idx
ON work_teams(work_id);


CREATE INDEX IF NOT EXISTS work_teams_team_idx
ON work_teams(team_id);


CREATE INDEX IF NOT EXISTS daily_goals_team_idx
ON daily_goals(team_id);


CREATE INDEX IF NOT EXISTS whatsapp_sends_goal_idx
ON whatsapp_sends(daily_goal_id);


CREATE INDEX IF NOT EXISTS whatsapp_sends_worker_idx
ON whatsapp_sends(worker_id);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_sends_goal_worker_unique_idx
ON whatsapp_sends(daily_goal_id, worker_id);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_sends_goal_worker_unique_idx
ON whatsapp_sends(daily_goal_id, worker_id);

CREATE INDEX IF NOT EXISTS workers_type_idx
ON workers(worker_type);

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'site_manager');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Kept as a separate migration-safe statement so existing databases gain the
-- new role when `npm run db:setup` is run again.
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'mason';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'helper';

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role user_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS works (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  address TEXT,
  city TEXT NOT NULL DEFAULT 'São João do Triunfo',
  manager_id UUID REFERENCES users(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'planejamento',
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  deadline DATE,
  budget_cents INTEGER NOT NULL DEFAULT 0,
  helpers_count INTEGER NOT NULL DEFAULT 0 CHECK (helpers_count >= 0),
  field_masons_count INTEGER NOT NULL DEFAULT 0 CHECK (field_masons_count >= 0),
  mason_monthly_salary_cents INTEGER NOT NULL DEFAULT 500000 CHECK (mason_monthly_salary_cents >= 0),
  helper_monthly_salary_cents INTEGER NOT NULL DEFAULT 160000 CHECK (helper_monthly_salary_cents >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ALTERs make the new fields available on databases created before this feature.
ALTER TABLE works ADD COLUMN IF NOT EXISTS helpers_count INTEGER NOT NULL DEFAULT 0 CHECK (helpers_count >= 0);
ALTER TABLE works ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'São João do Triunfo';
ALTER TABLE works ADD COLUMN IF NOT EXISTS field_masons_count INTEGER NOT NULL DEFAULT 0 CHECK (field_masons_count >= 0);
ALTER TABLE works ADD COLUMN IF NOT EXISTS mason_monthly_salary_cents INTEGER NOT NULL DEFAULT 500000 CHECK (mason_monthly_salary_cents >= 0);
ALTER TABLE works ADD COLUMN IF NOT EXISTS helper_monthly_salary_cents INTEGER NOT NULL DEFAULT 160000 CHECK (helper_monthly_salary_cents >= 0);

CREATE TABLE IF NOT EXISTS work_masons (
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (work_id, user_id)
);

CREATE TABLE IF NOT EXISTS mason_qr_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crew_access_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  crew_label TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS worker_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  access_code_id UUID NOT NULL REFERENCES crew_access_codes(id) ON DELETE CASCADE,
  worker_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  target_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS progress_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_goal_id UUID NOT NULL REFERENCES daily_goals(id) ON DELETE CASCADE,
  worker_session_id UUID REFERENCES worker_sessions(id) ON DELETE SET NULL,
  photo_url TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  spent_at DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Mensagens recebidas pelo webhook do WhatsApp. Nenhum envio é feito sem que
-- as credenciais do provedor sejam configuradas no ambiente.
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_message_id TEXT UNIQUE,
  phone_number TEXT,
  contact_name TEXT,
  message_type TEXT NOT NULL DEFAULT 'unknown',
  body TEXT,
  media_id TEXT,
  media_mime_type TEXT,
  media_caption TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS media_id TEXT;
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS media_mime_type TEXT;
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS media_caption TEXT;

CREATE TABLE IF NOT EXISTS weather_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  observed_at DATE NOT NULL,
  rain_mm NUMERIC(8, 2) NOT NULL DEFAULT 0,
  condition TEXT NOT NULL,
  delay_impact TEXT NOT NULL DEFAULT 'low',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS material_price_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_name TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  market_price_cents INTEGER NOT NULL,
  paid_price_cents INTEGER NOT NULL,
  source_url TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS crew_access_codes_code_idx ON crew_access_codes(code);
CREATE INDEX IF NOT EXISTS works_manager_id_idx ON works(manager_id);
CREATE INDEX IF NOT EXISTS work_masons_user_id_idx ON work_masons(user_id);
CREATE INDEX IF NOT EXISTS daily_goals_work_id_idx ON daily_goals(work_id);
CREATE INDEX IF NOT EXISTS expenses_work_id_idx ON expenses(work_id);
CREATE INDEX IF NOT EXISTS whatsapp_messages_phone_number_idx ON whatsapp_messages(phone_number);
CREATE INDEX IF NOT EXISTS whatsapp_messages_media_id_idx ON whatsapp_messages(media_id);

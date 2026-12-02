-- Nyitány adatbázis-séma (PostgreSQL 14+)
-- A szerver induláskor lefuttatja; minden utasítás többször is biztonságosan futtatható.

CREATE TABLE IF NOT EXISTS users (
  id          serial PRIMARY KEY,
  name        text NOT NULL,
  email       text NOT NULL,
  role        text NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')),
  pass_hash   text NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_uq ON users (lower(email));

CREATE TABLE IF NOT EXISTS sessions (
  token       text PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

CREATE TABLE IF NOT EXISTS events (
  id            serial PRIMARY KEY,
  name          text NOT NULL,
  slug          text NOT NULL UNIQUE,
  event_date    date NOT NULL,
  event_time    text NOT NULL DEFAULT '',
  venue         text NOT NULL DEFAULT '',
  capacity      integer NOT NULL DEFAULT 100 CHECK (capacity > 0),
  is_open       boolean NOT NULL DEFAULT true,
  gdpr_text     text NOT NULL DEFAULT 'Hozzájárulok, hogy a szervezők a megadott adataimat az esemény lebonyolításához kezeljék.',
  gdpr_days     integer NOT NULL DEFAULT 30 CHECK (gdpr_days > 0),
  anonymized    boolean NOT NULL DEFAULT false,
  mail_confirm_subject text NOT NULL DEFAULT '',
  mail_confirm_body    text NOT NULL DEFAULT '',
  mail_pre_subject     text NOT NULL DEFAULT '',
  mail_pre_body        text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS event_staff (
  event_id  integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id   integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level     text NOT NULL CHECK (level IN ('szerk','belep')),
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS ticket_types (
  id        serial PRIMARY KEY,
  event_id  integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name      text NOT NULL,
  price     integer NOT NULL DEFAULT 0 CHECK (price >= 0),
  sort      integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ticket_types_event_idx ON ticket_types (event_id);

-- Egyedi űrlapmezők. A válaszok a guests.answers JSON-ban, a mező kulcsa alatt.
CREATE TABLE IF NOT EXISTS form_fields (
  event_id  integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  key       text NOT NULL,
  label     text NOT NULL,
  type      text NOT NULL DEFAULT 'text' CHECK (type IN ('text','email','tel','select','checkbox')),
  required  boolean NOT NULL DEFAULT false,
  who       text NOT NULL DEFAULT 'mind' CHECK (who IN ('mind','foglalo')),
  options   jsonb NOT NULL DEFAULT '[]',
  locked    boolean NOT NULL DEFAULT false,
  sort      integer NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, key)
);

CREATE TABLE IF NOT EXISTS seat_tables (
  id        serial PRIMARY KEY,
  event_id  integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name      text NOT NULL,
  shape     text NOT NULL DEFAULT 'round' CHECK (shape IN ('round','rect')),
  seats     integer NOT NULL DEFAULT 8 CHECK (seats BETWEEN 1 AND 40),
  x         numeric(5,1) NOT NULL DEFAULT 50,
  y         numeric(5,1) NOT NULL DEFAULT 50
);
CREATE INDEX IF NOT EXISTS seat_tables_event_idx ON seat_tables (event_id);

CREATE TABLE IF NOT EXISTS registrations (
  id          serial PRIMARY KEY,
  event_id    integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  code        text NOT NULL,
  consent     boolean NOT NULL DEFAULT false,
  cancelled   boolean NOT NULL DEFAULT false,
  source      text NOT NULL DEFAULT 'staff' CHECK (source IN ('staff','public')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, code)
);

CREATE TABLE IF NOT EXISTS guests (
  id              serial PRIMARY KEY,
  registration_id integer NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  event_id        integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pos             integer NOT NULL,
  code            text NOT NULL UNIQUE,
  name            text NOT NULL,
  ticket_type_id  integer NOT NULL REFERENCES ticket_types(id),
  answers         jsonb NOT NULL DEFAULT '{}',
  table_id        integer REFERENCES seat_tables(id) ON DELETE SET NULL,
  checked_in_at   timestamptz
);
CREATE INDEX IF NOT EXISTS guests_reg_idx ON guests (registration_id);
CREATE INDEX IF NOT EXISTS guests_event_idx ON guests (event_id);

CREATE TABLE IF NOT EXISTS payments (
  id              serial PRIMARY KEY,
  registration_id integer NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  amount          integer NOT NULL CHECK (amount > 0),
  method          text NOT NULL,
  recorded_by     text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_reg_idx ON payments (registration_id);

-- Napló: csak hozzáírni lehet, a felületről nem törölhető.
CREATE TABLE IF NOT EXISTS audit_log (
  id          bigserial PRIMARY KEY,
  event_id    integer REFERENCES events(id) ON DELETE CASCADE,
  user_name   text NOT NULL,
  text        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_event_idx ON audit_log (event_id, created_at DESC);

CREATE TABLE IF NOT EXISTS emails_sent (
  id          bigserial PRIMARY KEY,
  event_id    integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_id    integer REFERENCES guests(id) ON DELETE SET NULL,
  to_email    text NOT NULL,
  to_name     text NOT NULL DEFAULT '',
  subject     text NOT NULL,
  template    text NOT NULL,
  sent_by     text NOT NULL,
  status      text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed')),
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS emails_sent_event_idx ON emails_sent (event_id, created_at DESC);

-- Jegytípusonkénti keret (NULL = nincs külön korlát, csak az esemény létszámkerete).
ALTER TABLE ticket_types ADD COLUMN IF NOT EXISTS quota integer;
ALTER TABLE guests ADD COLUMN IF NOT EXISTS checkin_op text;
CREATE UNIQUE INDEX IF NOT EXISTS guests_checkin_op_uq ON guests (checkin_op) WHERE checkin_op IS NOT NULL;

-- Segédek eseményenkénti hozzáférése: mely területekhez nyúlhatnak (a régi level oszlopból töltjük fel).
ALTER TABLE event_staff ADD COLUMN IF NOT EXISTS perms text[];
UPDATE event_staff SET perms = CASE WHEN level = 'belep' THEN ARRAY['belep'] ELSE ARRAY['attekintes','jel','fiz','ules','belep','email','naplo'] END WHERE perms IS NULL;

-- Támogatói jegy: eseményenként ki-be kapcsolható, csak a fizetendőt növeli, létszámba nem számít.
ALTER TABLE events ADD COLUMN IF NOT EXISTS support_on boolean NOT NULL DEFAULT false;
ALTER TABLE events ADD COLUMN IF NOT EXISTS support_name text NOT NULL DEFAULT 'Támogatói jegy';
ALTER TABLE events ADD COLUMN IF NOT EXISTS support_price integer NOT NULL DEFAULT 5000 CHECK (support_price >= 0);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS support_qty integer NOT NULL DEFAULT 0 CHECK (support_qty BETWEEN 0 AND 100);

-- A terem alaprajza (színpad, alakzatok, vonalak, feliratok). NULL = az alap alaprajz.
-- room_ver minden mentéssel nő, így két szerkesztő nem írja felül egymást észrevétlenül.
ALTER TABLE events ADD COLUMN IF NOT EXISTS room_items jsonb;
ALTER TABLE events ADD COLUMN IF NOT EXISTS room_ver integer NOT NULL DEFAULT 0;

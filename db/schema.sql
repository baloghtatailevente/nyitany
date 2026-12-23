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

-- Egyszer lefutó adatátalakítások jelzői (a séma minden induláskor lefut, ezek csak egyszer).
CREATE TABLE IF NOT EXISTS schema_flags (key text PRIMARY KEY);

-- Új területek (kivetítő, szavazás, ruhatár): aki eddig mindenhez hozzáfért, ezekhez is megkapja egyszer.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_flags WHERE key = 'areas_v2') THEN
    UPDATE event_staff SET perms = perms || ARRAY['kivetito','szavazas','ruhatar']
      WHERE perms @> ARRAY['attekintes','jel','fiz','ules','belep','email','naplo'];
    INSERT INTO schema_flags (key) VALUES ('areas_v2');
  END IF;
END $$;

-- Kivetítő: titkos link (bejelentkezés nélkül nyitható a tévén), váltakozó üzenetek, nevek mutatása.
-- screen_ping: próbaüdvözlés időpontja (a beállításnál a tévé kipróbálásához).
ALTER TABLE events ADD COLUMN IF NOT EXISTS screen_token text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS screen_msgs jsonb NOT NULL DEFAULT '[]';
ALTER TABLE events ADD COLUMN IF NOT EXISTS screen_names boolean NOT NULL DEFAULT true;
ALTER TABLE events ADD COLUMN IF NOT EXISTS screen_ping timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS events_screen_token_uq ON events (screen_token) WHERE screen_token IS NOT NULL;

-- Szavazás: a kérdés és a lehetőségek; a szavazólap vendégenként egy titkos kóddal megy ki e-mailben.
-- status: draft (még nem ment ki), open (lehet szavazni), closed (lezárva).
CREATE TABLE IF NOT EXISTS polls (
  id          serial PRIMARY KEY,
  event_id    integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  question    text NOT NULL,
  options     jsonb NOT NULL DEFAULT '[]',
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','closed')),
  audience    text NOT NULL DEFAULT 'bent' CHECK (audience IN ('bent','mind')),
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS polls_event_idx ON polls (event_id);
-- Egy e-mail címre egy szavazólap jut szavazásonként (az email oszlop csak ehhez kell, anonimizáláskor törlődik).
CREATE TABLE IF NOT EXISTS poll_ballots (
  id          serial PRIMARY KEY,
  poll_id     integer NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  guest_id    integer REFERENCES guests(id) ON DELETE SET NULL,
  email       text NOT NULL DEFAULT '',
  token       text NOT NULL UNIQUE,
  choice      text,
  voted_at    timestamptz,
  sent_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS poll_ballots_poll_idx ON poll_ballots (poll_id);

-- Közös fájltár eseményenként (forgatókönyv, beszédek, zenék listája…). A fájl az adatbázisban van,
-- így a pg_dump mentés ezt is tartalmazza.
CREATE TABLE IF NOT EXISTS event_files (
  id          serial PRIMARY KEY,
  event_id    integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name        text NOT NULL,
  mime        text NOT NULL DEFAULT 'application/octet-stream',
  size        integer NOT NULL,
  data        bytea NOT NULL,
  uploaded_by text NOT NULL,
  uploader_id integer REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_files_event_idx ON event_files (event_id, created_at DESC);

-- Ruhatár: a vendég belépőjéhez rendelt fogasszám. Kiadás után a szám felszabadul.
ALTER TABLE guests ADD COLUMN IF NOT EXISTS cloak_no text;
ALTER TABLE guests ADD COLUMN IF NOT EXISTS cloak_in_at timestamptz;
ALTER TABLE guests ADD COLUMN IF NOT EXISTS cloak_out_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS guests_cloak_uq ON guests (event_id, lower(cloak_no)) WHERE cloak_no IS NOT NULL AND cloak_out_at IS NULL;

-- Kivetítő színkombója (lásd public/screen.css).
ALTER TABLE events ADD COLUMN IF NOT EXISTS screen_theme text NOT NULL DEFAULT 'ejfel';

-- Várólista: ha betelt az esemény (vagy egy jegytípus), a vendég feliratkozhat. A létszámba, az ülésrendbe
-- és a beléptetésbe nem számít; a szervező a Felvétel gombbal teszi át rendes jelentkezéssé.
ALTER TABLE events ADD COLUMN IF NOT EXISTS waitlist_on boolean NOT NULL DEFAULT true;
CREATE TABLE IF NOT EXISTS waitlist (
  id          serial PRIMARY KEY,
  event_id    integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name        text NOT NULL,
  email       text NOT NULL DEFAULT '',
  answers     jsonb NOT NULL DEFAULT '{}',
  tickets     jsonb NOT NULL DEFAULT '{}',
  people      integer NOT NULL CHECK (people BETWEEN 1 AND 30),
  consent     boolean NOT NULL DEFAULT false,
  status      text NOT NULL DEFAULT 'var' CHECK (status IN ('var','felveve')),
  reg_id      integer REFERENCES registrations(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  done_at     timestamptz,
  done_by     text
);
CREATE INDEX IF NOT EXISTS waitlist_event_idx ON waitlist (event_id, created_at);

-- Eseményenként kikapcsolható funkciók (ruhatar, kivetito, szavazas, fajl): a kikapcsoltak nem jelennek meg a menüben.
ALTER TABLE events ADD COLUMN IF NOT EXISTS features_off text[] NOT NULL DEFAULT '{}';

-- Fájltár mappái (mint egy Google Drive). parent_id NULL: a fájltár gyökerében van. Hozzáférés: ha share_custom
-- igaz, share_all a mindenkire (az eseményhez rendeltekre) vonatkozó szint (none/view/edit), share_users
-- személyenként felülírja ({"felhasználó-id": szint}); különben a szülőmappát követi. Lásd src/api.js fileAccess.
CREATE TABLE IF NOT EXISTS file_folders (
  id           serial PRIMARY KEY,
  event_id     integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  parent_id    integer REFERENCES file_folders(id) ON DELETE CASCADE,
  name         text NOT NULL,
  owner_id     integer REFERENCES users(id) ON DELETE SET NULL,
  owner_name   text NOT NULL,
  share_custom boolean NOT NULL DEFAULT false,
  share_all    text NOT NULL DEFAULT 'edit' CHECK (share_all IN ('none','view','edit')),
  share_users  jsonb NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS file_folders_event_idx ON file_folders (event_id, parent_id);
ALTER TABLE event_files ADD COLUMN IF NOT EXISTS folder_id integer REFERENCES file_folders(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS event_files_folder_idx ON event_files (folder_id);

-- A várólistás és a szavazólevél sablonja eseményenként. NULL: az alapszöveg (src/defaults.js).
ALTER TABLE events ADD COLUMN IF NOT EXISTS mail_wait_subject text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS mail_wait_body text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS mail_poll_subject text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS mail_poll_body text;

-- Saját kivetítő-színkombók eseményenként (legfeljebb 3): [{id, name, bg, b1, b2, b3, fl}], színek #rrggbb.
-- A kiválasztott saját kombó azonosítója a screen_theme-be kerül (pl. "c1a2b3").
ALTER TABLE events ADD COLUMN IF NOT EXISTS screen_themes jsonb NOT NULL DEFAULT '[]';

-- Ülésrend székenként: az asztalon belüli szék sorszáma (1..seats). Aki asztalnál ül, annak mindig van széke;
-- egy széken egyszerre egy vendég ülhet. A korábbi ültetések egyszer sorszámot kapnak (a foglalás sorrendjében).
ALTER TABLE guests ADD COLUMN IF NOT EXISTS seat_no integer CHECK (seat_no BETWEEN 1 AND 40);
CREATE UNIQUE INDEX IF NOT EXISTS guests_seat_uq ON guests (table_id, seat_no) WHERE table_id IS NOT NULL AND seat_no IS NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_flags WHERE key = 'seat_no_v1') THEN
    UPDATE guests g SET seat_no = s.rn FROM (
      SELECT id, row_number() OVER (PARTITION BY table_id ORDER BY registration_id, pos, id) AS rn FROM guests WHERE table_id IS NOT NULL
    ) s WHERE g.id = s.id AND s.rn <= 40;
    INSERT INTO schema_flags (key) VALUES ('seat_no_v1');
  END IF;
END $$;

-- Beléptető kivetítők párosítása (mint az AirPlay): a beléptetés módban nyitott kivetítő kap egy saját azonosítót
-- és egy 4 jegyű kódot; a beléptető a saját telefonján beírja a kódot, és onnantól a kivetítő csak az ő
-- beléptetéseit mutatja. dev: a beléptető eszköz azonosítója (a böngészőjében tárolva), a vendég sorában
-- checkin_dev-ként rögzül. Párosítás után a kód törlődik; leválasztáskor a kivetítő új kódot kap.
CREATE TABLE IF NOT EXISTS screen_pairs (
  id          text PRIMARY KEY,
  event_id    integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  code        text,
  dev         text,
  dev_name    text,
  seen_at     timestamptz NOT NULL DEFAULT now(),
  paired_at   timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS screen_pairs_code_uq ON screen_pairs (event_id, code) WHERE code IS NOT NULL;
CREATE INDEX IF NOT EXISTS screen_pairs_dev_idx ON screen_pairs (event_id, dev);
ALTER TABLE guests ADD COLUMN IF NOT EXISTS checkin_dev text;

-- A beléptető kivetítőn ennyi másodpercig látszik egy érkező (ha mások is várnak, rövidebb ideig).
ALTER TABLE events ADD COLUMN IF NOT EXISTS screen_show integer NOT NULL DEFAULT 8 CHECK (screen_show BETWEEN 3 AND 60);

-- Tombola: a felajánlott tárgyak listája (sorsolás nincs). no: eseményenkénti sorszám, törléskor sem lép vissza.
-- donor: ki hozta (név vagy cég); anonimizáláskor törlődik.
CREATE TABLE IF NOT EXISTS tombola_items (
  id          serial PRIMARY KEY,
  event_id    integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  no          integer NOT NULL,
  what        text NOT NULL,
  donor       text NOT NULL DEFAULT '',
  note        text NOT NULL DEFAULT '',
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, no)
);
-- A tombola következő sorszámához: a valaha kiadott legnagyobb (törléskor sem csökken).
ALTER TABLE events ADD COLUMN IF NOT EXISTS tombola_seq integer NOT NULL DEFAULT 0;
-- Új terület (tombola): aki eddig mindenhez hozzáfért, ehhez is megkapja egyszer.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_flags WHERE key = 'areas_v3') THEN
    UPDATE event_staff SET perms = perms || ARRAY['tombola']
      WHERE perms @> ARRAY['attekintes','jel','fiz','ules','belep','ruhatar','kivetito','szavazas','email','naplo'];
    INSERT INTO schema_flags (key) VALUES ('areas_v3');
  END IF;
END $$;

-- Szelfi-automata: titkos, kézzel is beírható link (booth_token), a beállítások és a képtervek. NULL: az alapértékek.
-- booth_folder_id: a fájltár mappája, ahová a képek kerülnek („Szelfik”); ha törlik, a következő kép újat nyit.
-- booth_owner_id: aki a linket létrehozta; az övé lesz a mappa, így ő is törölhet belőle.
ALTER TABLE events ADD COLUMN IF NOT EXISTS booth_token text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS booth_cfg jsonb NOT NULL DEFAULT '{}';
ALTER TABLE events ADD COLUMN IF NOT EXISTS booth_designs jsonb;
ALTER TABLE events ADD COLUMN IF NOT EXISTS booth_folder_id integer REFERENCES file_folders(id) ON DELETE SET NULL;
ALTER TABLE events ADD COLUMN IF NOT EXISTS booth_owner_id integer REFERENCES users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS events_booth_token_uq ON events (booth_token) WHERE booth_token IS NOT NULL;
-- booth_op: az automata saját azonosítója a képhez, így az újraküldött feltöltés nem kerül be kétszer.
-- share_token: a vendégnek mutatott QR-kód titkos kulcsa; a fájl törlésével a link is megszűnik.
ALTER TABLE event_files ADD COLUMN IF NOT EXISTS booth_op text;
ALTER TABLE event_files ADD COLUMN IF NOT EXISTS share_token text;
CREATE UNIQUE INDEX IF NOT EXISTS event_files_booth_op_uq ON event_files (event_id, booth_op) WHERE booth_op IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS event_files_share_uq ON event_files (share_token) WHERE share_token IS NOT NULL;
-- A képtervekhez feltöltött hátterek, logók (nem a fájltárban, mert a tervhez tartoznak).
-- screen_ok: a vendég az automatán engedte, hogy a képe a kivetítőre kerüljön. booth_mailed: hová küldte már el az automata
-- (a címek lenyomata, hogy az újraküldött kérés ne menjen ki kétszer). booth_deleted: a vendég által törölt képek, hogy egy
-- késve beérkező feltöltés se hozza vissza őket.
ALTER TABLE event_files ADD COLUMN IF NOT EXISTS screen_ok boolean NOT NULL DEFAULT false;
ALTER TABLE event_files ADD COLUMN IF NOT EXISTS booth_mailed text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS booth_deleted (
  event_id integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  op       text NOT NULL,
  PRIMARY KEY (event_id, op)
);

CREATE TABLE IF NOT EXISTS booth_assets (
  event_id    integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  id          text NOT NULL,
  mime        text NOT NULL,
  data        bytea NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, id)
);
-- A linket megnyitó gépek: milyen kamerát látnak, melyiket használják (cam: az adminban választott, NULL: automatikus).
CREATE TABLE IF NOT EXISTS booth_devices (
  event_id    integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  id          text NOT NULL,
  cams        jsonb NOT NULL DEFAULT '[]',
  cam_now     text NOT NULL DEFAULT '',
  cam         text,
  pending     integer NOT NULL DEFAULT 0,
  note        text NOT NULL DEFAULT '',
  print_at    timestamptz,
  seen_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, id)
);
-- Új terület (szelfi): aki eddig mindenhez hozzáfért, ehhez is megkapja egyszer.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_flags WHERE key = 'areas_v4') THEN
    UPDATE event_staff SET perms = perms || ARRAY['szelfi']
      WHERE perms @> ARRAY['attekintes','jel','fiz','ules','belep','ruhatar','kivetito','szavazas','tombola','email','naplo'];
    INSERT INTO schema_flags (key) VALUES ('areas_v4');
  END IF;
END $$;
ALTER TABLE events ADD COLUMN IF NOT EXISTS mail_change_subject text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS mail_change_body text;

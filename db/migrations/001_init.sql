-- Zaverik Barrio · esquema inicial (hito 1: primer pedido)
-- Cada registro operativo pertenece a un comercio (business_id) y Postgres
-- aplica seguridad por fila con la variable de sesión app.business_id.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------- comercio
CREATE TABLE businesses (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,40}$'),
  vertical        text NOT NULL DEFAULT 'agua',          -- reutilizable: 'barberia' en el futuro
  name            text NOT NULL,                         -- nombre comercial
  tagline         text,
  logo_url        text,
  primary_color   text NOT NULL DEFAULT '#0b6bcb',
  phone           text,
  timezone        text NOT NULL DEFAULT 'America/Mexico_City',
  folio_prefix    text NOT NULL CHECK (folio_prefix ~ '^[A-Z]{2,4}$'),
  folio_seq       integer NOT NULL DEFAULT 1000,
  settings        jsonb NOT NULL DEFAULT '{}'::jsonb,    -- reglas configurables (ver src/core/settings.ts)
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Usuarios del comercio (dueño, encargado, repartidor). Base reutilizable.
CREATE TABLE app_users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id     uuid NOT NULL REFERENCES businesses(id),
  name            text NOT NULL,
  email           text NOT NULL,
  phone           text,
  role            text NOT NULL CHECK (role IN ('owner','manager','driver')),
  password_hash   text NOT NULL,
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email)
);
CREATE INDEX ON app_users (business_id);

-- ---------------------------------------------------------------- catálogo y cobertura
CREATE TABLE neighborhoods (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         uuid NOT NULL REFERENCES businesses(id),
  name                text NOT NULL,
  delivery_fee_cents  integer NOT NULL DEFAULT 0 CHECK (delivery_fee_cents >= 0),
  active              boolean NOT NULL DEFAULT true,
  sort                integer NOT NULL DEFAULT 0,
  UNIQUE (business_id, name)
);

CREATE TABLE products (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id     uuid NOT NULL REFERENCES businesses(id),
  name            text NOT NULL,
  liters          numeric(6,2) NOT NULL DEFAULT 0,
  price_cents     integer NOT NULL CHECK (price_cents >= 0),
  returnable      boolean NOT NULL DEFAULT true,          -- usa envase retornable
  deposit_cents   integer NOT NULL DEFAULT 0 CHECK (deposit_cents >= 0), -- depósito por envase prestado
  active          boolean NOT NULL DEFAULT true,
  sort            integer NOT NULL DEFAULT 0
);
CREATE INDEX ON products (business_id);

-- Plantilla semanal de ventanas por colonia
CREATE TABLE window_templates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id     uuid NOT NULL REFERENCES businesses(id),
  neighborhood_id uuid NOT NULL REFERENCES neighborhoods(id),
  weekday         smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6), -- 0 = domingo
  start_time      time NOT NULL,
  end_time        time NOT NULL CHECK (end_time > start_time),
  max_orders      integer CHECK (max_orders > 0),
  max_units       integer CHECK (max_units > 0),
  active          boolean NOT NULL DEFAULT true,
  UNIQUE (neighborhood_id, weekday, start_time)
);

CREATE TABLE blocked_dates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id     uuid NOT NULL REFERENCES businesses(id),
  neighborhood_id uuid REFERENCES neighborhoods(id),     -- NULL = todo el comercio
  date            date NOT NULL,
  reason          text
);
CREATE UNIQUE INDEX blocked_dates_uniq ON blocked_dates (business_id, COALESCE(neighborhood_id, '00000000-0000-0000-0000-000000000000'::uuid), date);

-- Ventana concreta (fecha + horario + colonia) con su cupo. Se genera desde la plantilla.
CREATE TABLE slots (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id     uuid NOT NULL REFERENCES businesses(id),
  neighborhood_id uuid NOT NULL REFERENCES neighborhoods(id),
  date            date NOT NULL,
  start_time      time NOT NULL,
  end_time        time NOT NULL CHECK (end_time > start_time),
  max_orders      integer CHECK (max_orders > 0),
  max_units       integer CHECK (max_units > 0),
  reserved_orders integer NOT NULL DEFAULT 0 CHECK (reserved_orders >= 0),
  reserved_units  integer NOT NULL DEFAULT 0 CHECK (reserved_units >= 0),
  closed          boolean NOT NULL DEFAULT false,
  UNIQUE (neighborhood_id, date, start_time),
  CHECK (max_orders IS NULL OR reserved_orders <= max_orders),
  CHECK (max_units  IS NULL OR reserved_units  <= max_units)
);
CREATE INDEX ON slots (business_id, date);

-- ---------------------------------------------------------------- clientes
CREATE TABLE customers (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id           uuid NOT NULL REFERENCES businesses(id),
  name                  text NOT NULL,
  phone                 text NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
  privacy_accepted_at   timestamptz,
  created_by_order_key  text,                    -- clave del pedido que dio de alta al cliente
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, phone)
);

-- Acceso privado del cliente: el enlace lleva un token aleatorio; solo guardamos su hash.
CREATE TABLE customer_tokens (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id     uuid NOT NULL REFERENCES businesses(id),
  customer_id     uuid NOT NULL REFERENCES customers(id),
  token_hash      text NOT NULL UNIQUE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_used_at    timestamptz,
  revoked_at      timestamptz
);
CREATE INDEX ON customer_tokens (customer_id);

-- Domicilios: el consumo se calcula por domicilio (casa y negocio por separado)
CREATE TABLE addresses (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id     uuid NOT NULL REFERENCES businesses(id),
  customer_id     uuid NOT NULL REFERENCES customers(id),
  label           text NOT NULL DEFAULT 'Casa',
  street          text NOT NULL,
  ext_number      text NOT NULL,
  neighborhood_id uuid NOT NULL REFERENCES neighborhoods(id),
  refs            text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON addresses (customer_id);

-- ---------------------------------------------------------------- pedidos
CREATE TABLE orders (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         uuid NOT NULL REFERENCES businesses(id),
  folio               text NOT NULL,
  customer_id         uuid NOT NULL REFERENCES customers(id),
  address_id          uuid NOT NULL REFERENCES addresses(id),
  slot_id             uuid NOT NULL REFERENCES slots(id),
  -- copia del compromiso horario al confirmar (la ventana real prometida)
  delivery_date       date NOT NULL,
  window_start        time NOT NULL,
  window_end          time NOT NULL,
  -- estado de entrega y estado de pago se manejan por separado
  delivery_status     text NOT NULL DEFAULT 'scheduled'
                        CHECK (delivery_status IN ('scheduled','assigned','out_for_delivery','delivered','partial','failed','cancelled')),
  payment_method      text NOT NULL CHECK (payment_method IN ('cash','transfer')),
  payment_status      text NOT NULL DEFAULT 'pending'
                        CHECK (payment_status IN ('pending','cash_received','transfer_pending','transfer_confirmed','refunded')),
  units               integer NOT NULL CHECK (units > 0),
  empties_expected    integer NOT NULL DEFAULT 0 CHECK (empties_expected >= 0),
  subtotal_cents      integer NOT NULL,
  delivery_fee_cents  integer NOT NULL,
  deposit_cents       integer NOT NULL,
  total_cents         integer NOT NULL,
  channel             text NOT NULL CHECK (channel IN ('web','counter','phone','whatsapp')),
  source              text,                               -- qr, enlace, recordatorio...
  idempotency_key     text NOT NULL,
  driver_id           uuid REFERENCES app_users(id),
  created_by_user_id  uuid REFERENCES app_users(id),
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  cancelled_at        timestamptz,
  cancelled_by        text,
  cancel_reason       text,
  UNIQUE (business_id, folio),
  UNIQUE (business_id, idempotency_key)
);
CREATE INDEX ON orders (business_id, delivery_date);
CREATE INDEX ON orders (customer_id);

CREATE TABLE order_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id       uuid NOT NULL REFERENCES businesses(id),
  order_id          uuid NOT NULL REFERENCES orders(id),
  product_id        uuid NOT NULL REFERENCES products(id),
  name              text NOT NULL,
  liters            numeric(6,2) NOT NULL,
  unit_price_cents  integer NOT NULL,
  deposit_cents     integer NOT NULL DEFAULT 0,
  qty               integer NOT NULL CHECK (qty > 0),
  delivered_qty     integer,                              -- cantidad real (hito 2)
  returned_empties  integer                               -- envases recuperados (hito 2)
);
CREATE INDEX ON order_items (order_id);

-- Bitácora: quién hizo qué y cuándo (pedidos, caja, inventario, envases)
CREATE TABLE audit_events (
  id              bigserial PRIMARY KEY,
  business_id     uuid NOT NULL REFERENCES businesses(id),
  entity          text NOT NULL,
  entity_id       uuid,
  action          text NOT NULL,
  actor_type      text NOT NULL CHECK (actor_type IN ('customer','user','system')),
  actor_id        uuid,
  data            jsonb NOT NULL DEFAULT '{}'::jsonb,
  at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_events (business_id, entity, entity_id);

-- ---------------------------------------------------------------- seguridad por fila
-- La app opera con el rol barrio_app (sin BYPASSRLS) y en cada transacción fija
-- app.business_id. Sin esa variable, las consultas no devuelven filas operativas.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'barrio_app') THEN
    CREATE ROLE barrio_app NOLOGIN;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app_business_id() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.business_id', true), '')::uuid $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['app_users','neighborhoods','products','window_templates','blocked_dates',
                           'slots','customers','customer_tokens','addresses','orders','order_items','audit_events']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (business_id = app_business_id()) WITH CHECK (business_id = app_business_id())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO barrio_app', t);
  END LOOP;
END $$;

-- El comercio es información pública (nombre, colores, teléfono) para resolver el enlace/QR.
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
CREATE POLICY public_read ON businesses FOR SELECT USING (true);
CREATE POLICY own_update ON businesses FOR UPDATE USING (id = app_business_id()) WITH CHECK (id = app_business_id());
GRANT SELECT, UPDATE ON businesses TO barrio_app;
GRANT USAGE, SELECT ON SEQUENCE audit_events_id_seq TO barrio_app;

-- Inicio de sesión del panel: búsqueda por correo antes de conocer el comercio.
CREATE OR REPLACE FUNCTION auth_find_user(p_email text)
  RETURNS TABLE (id uuid, business_id uuid, name text, role text, password_hash text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    SELECT id, business_id, name, role, password_hash FROM app_users
    WHERE lower(email) = lower(p_email) AND active
$$;
REVOKE ALL ON FUNCTION auth_find_user(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_find_user(text) TO barrio_app;

-- El rol de conexión puede asumir barrio_app (SET LOCAL ROLE) en cada transacción.
-- Las funciones SECURITY DEFINER corren como el dueño de las tablas (no sujeto a RLS
-- porque no se usa FORCE ROW LEVEL SECURITY); barrio_app sí queda sujeto a RLS.
GRANT barrio_app TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO barrio_app;

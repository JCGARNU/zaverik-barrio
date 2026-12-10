-- Zaverik Barrio · hito 3: alertas de recompra, repartidores por colonia y colonias del catálogo SEPOMEX.

-- Colonia real: municipio y tipo de asentamiento según SEPOMEX; repartidor que la atiende.
ALTER TABLE neighborhoods
  ADD COLUMN municipality    text,
  ADD COLUMN settlement_kind text,
  ADD COLUMN driver_id       uuid REFERENCES app_users(id);

-- Alerta de recompra: a un cliente ya le toca su garrafón. Queda en rojo hasta que alguien da OK.
CREATE TABLE reorder_alerts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id   uuid NOT NULL REFERENCES businesses(id),
  customer_id   uuid NOT NULL REFERENCES customers(id),
  due_date      date NOT NULL,
  cycle_days    integer NOT NULL CHECK (cycle_days BETWEEN 1 AND 90),
  cycle_source  text NOT NULL CHECK (cycle_source IN ('declared','history')),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open','ok','ordered')),
  notified_at   timestamptz,
  notified_by   uuid REFERENCES app_users(id),
  ok_at         timestamptz,
  ok_by         uuid REFERENCES app_users(id),
  ok_result     text CHECK (ok_result IN ('will_order','not_now','no_answer','ordered')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, due_date)
);
CREATE INDEX ON reorder_alerts (business_id, status);
ALTER TABLE reorder_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON reorder_alerts USING (business_id = app_business_id()) WITH CHECK (business_id = app_business_id());
GRANT SELECT, INSERT, UPDATE ON reorder_alerts TO barrio_app;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE 'REVOKE ALL ON reorder_alerts FROM anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL ON reorder_alerts FROM authenticated'; END IF;
END $$;

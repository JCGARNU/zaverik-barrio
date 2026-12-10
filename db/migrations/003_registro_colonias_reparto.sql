-- Zaverik Barrio · hito 2: registro fácil de clientes, colonias por código postal y reparto.

-- Colonias con código postal: el cliente escribe su CP y solo ve las colonias de esa zona.
ALTER TABLE neighborhoods ADD COLUMN postal_code text CHECK (postal_code ~ '^[0-9]{5}$');

-- Clientes: quién y cómo se registró, envases prestados y cada cuánto suele pedir.
ALTER TABLE customers
  ALTER COLUMN name SET DEFAULT '',
  ADD COLUMN created_via   text NOT NULL DEFAULT 'web' CHECK (created_via IN ('web','qr','driver','owner','import')),
  ADD COLUMN registered_by uuid REFERENCES app_users(id),
  ADD COLUMN units_lent    integer NOT NULL DEFAULT 0 CHECK (units_lent >= 0),
  ADD COLUMN reorder_days  integer CHECK (reorder_days BETWEEN 1 AND 90),
  ADD COLUMN usual_units   integer CHECK (usual_units BETWEEN 1 AND 50),
  -- Hábito declarado (cada cuánto y cuántos) va aparte del cálculo con historial del hito 3.
  ADD COLUMN habit_set_by  text CHECK (habit_set_by IN ('customer','driver','owner')),
  ADD COLUMN habit_set_at  timestamptz,
  ADD COLUMN notes         text;

-- Tipo de acceso privado: web (al pedir), liga personal (WhatsApp) o etiqueta QR del garrafón.
ALTER TABLE customer_tokens
  ADD COLUMN kind text NOT NULL DEFAULT 'web' CHECK (kind IN ('web','link','label'));

-- Vecinos que piden una colonia donde aún no se entrega (lista de espera).
CREATE TABLE coverage_requests (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id  uuid NOT NULL REFERENCES businesses(id),
  phone        text NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
  postal_code  text CHECK (postal_code ~ '^[0-9]{5}$'),
  colonia      text NOT NULL CHECK (length(colonia) BETWEEN 2 AND 80),
  name         text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz,
  UNIQUE (business_id, phone, colonia)
);
CREATE INDEX ON coverage_requests (business_id, resolved_at);
ALTER TABLE coverage_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON coverage_requests USING (business_id = app_business_id()) WITH CHECK (business_id = app_business_id());
GRANT SELECT, INSERT, UPDATE ON coverage_requests TO barrio_app;

-- Cierre de la entrega: lo que realmente pasó en la puerta.
ALTER TABLE orders
  ADD COLUMN delivered_at        timestamptz,
  ADD COLUMN delivered_by        uuid REFERENCES app_users(id),
  ADD COLUMN cash_received_cents integer CHECK (cash_received_cents >= 0),
  ADD COLUMN empties_received    integer CHECK (empties_received >= 0),
  ADD COLUMN failure_reason      text,
  ADD COLUMN on_the_way_at       timestamptz;

-- El dueño edita sus horarios por colonia (quitar un día u horario).
GRANT DELETE ON window_templates TO barrio_app;

-- WhatsApp del negocio: botón "Escríbenos" en la página del cliente. Los avisos salen del teléfono de quien los manda.
ALTER TABLE businesses ADD COLUMN whatsapp text CHECK (whatsapp ~ '^[0-9]{10}$');

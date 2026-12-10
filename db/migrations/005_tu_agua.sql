-- Zaverik Barrio · plus "Tu agua" del cliente: cuántas personas toman agua en su casa.
-- Sirve para su meta diaria (guía general) y para estimar cuándo se le acaba el garrafón
-- cuando todavía no hay hábito declarado ni historial suficiente.
ALTER TABLE customers ADD COLUMN household_size integer CHECK (household_size BETWEEN 1 AND 20);

ALTER TABLE reorder_alerts DROP CONSTRAINT reorder_alerts_cycle_source_check;
ALTER TABLE reorder_alerts ADD CONSTRAINT reorder_alerts_cycle_source_check
  CHECK (cycle_source IN ('declared','history','household'));

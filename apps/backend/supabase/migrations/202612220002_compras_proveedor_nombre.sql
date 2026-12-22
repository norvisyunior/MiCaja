-- MiCaja - proveedor de compras (2026-12-22)
-- Migración aditiva: guarda el nombre del proveedor como foto del momento de
-- la compra. La agenda de proveedores es local del dispositivo; el backend
-- solo conserva este texto para mostrarlo en el historial sincronizado.

select set_config('app.admin', 'true', false);

alter table compras
  add column if not exists proveedor_nombre text;

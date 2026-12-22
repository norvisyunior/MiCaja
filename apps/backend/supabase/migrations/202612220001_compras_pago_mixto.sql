-- MiCaja - pago mixto en compras (2026-12-22)
-- Migración aditiva: guarda la porción en efectivo y la porción por
-- transferencia de cada compra y permite `forma_pago = 'mixto'`.

select set_config('app.admin', 'true', false);

alter table compras
  add column if not exists monto_efectivo numeric(14,2) not null default 0,
  add column if not exists monto_digital numeric(14,2) not null default 0;

-- Las compras anteriores se pagaron con un único método.
update compras
   set monto_efectivo = case when forma_pago = 'efectivo' then total else 0 end,
       monto_digital = case when forma_pago = 'digital' then total else 0 end
 where monto_efectivo = 0
   and monto_digital = 0
   and forma_pago in ('efectivo', 'digital');

alter table compras drop constraint if exists compras_forma_pago_check;
alter table compras add constraint compras_forma_pago_check
  check (forma_pago in ('efectivo', 'digital', 'mixto'));

alter table compras drop constraint if exists compras_montos_check;
alter table compras add constraint compras_montos_check
  check (
    monto_efectivo >= 0
    and monto_digital >= 0
    and (
      (forma_pago = 'efectivo'
        and monto_efectivo = total
        and monto_digital = 0)
      or (forma_pago = 'digital'
        and monto_efectivo = 0
        and monto_digital = total)
      or (forma_pago = 'mixto'
        and monto_efectivo > 0
        and monto_digital > 0
        and abs(monto_efectivo + monto_digital - total) <= 0.01)
    )
  );

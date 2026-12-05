-- MiCaja — backfill del usuario que cerró los turnos históricos

select set_config('app.admin', 'true', false);

update turnos_caja
   set cerrado_por = usuario_id
 where cierre is not null
   and cerrado_por is null;

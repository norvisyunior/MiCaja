-- MiCaja — registrar quién cerró cada turno

select set_config('app.admin', 'true', false);

alter table turnos_caja
  add column if not exists cerrado_por uuid;

do $$ begin
  alter table turnos_caja
    add constraint turnos_caja_cerrado_por_fkey
    foreign key (empresa_id, cerrado_por) references usuarios(empresa_id, id);
exception when duplicate_object then null; end $$;

create index if not exists ix_turnos_caja_cerrado_por
  on turnos_caja (empresa_id, cerrado_por);

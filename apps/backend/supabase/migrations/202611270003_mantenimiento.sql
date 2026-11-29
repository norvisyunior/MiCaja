-- MiCaja — mantenimiento manual de tablas de historial (2026-11-27)

select set_config('app.admin', 'true', false);

create table if not exists sync_operation_tombstones (
  empresa_id uuid not null references empresas(id) on delete cascade,
  operation_id uuid not null,
  dispositivo_id uuid not null,
  estado text not null,
  eliminado_en timestamptz not null default now(),
  primary key (empresa_id, operation_id)
);

create table if not exists exportaciones_mantenimiento (
  id uuid primary key default gen_random_uuid(),
  tabla text not null,
  filtros jsonb not null,
  filas integer not null,
  admin_id uuid references admin_usuarios(id),
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null default now() + interval '24 hours',
  usado_en timestamptz
);

create index if not exists ix_sync_operation_tombstones_empresa
  on sync_operation_tombstones (empresa_id, eliminado_en);
create index if not exists ix_exportaciones_mantenimiento_admin
  on exportaciones_mantenimiento (admin_id, creado_en desc);
create index if not exists ix_auditoria_created_at
  on auditoria (created_at);
create index if not exists ix_sync_operations_processed_at
  on sync_operations (processed_at)
  where estado in ('aplicada', 'rechazada');
create index if not exists ix_licencias_eventos_created_at
  on licencias_eventos (created_at);

alter table sync_operation_tombstones enable row level security;
alter table sync_operation_tombstones force row level security;
drop policy if exists sync_operation_tombstones_admin on sync_operation_tombstones;
create policy sync_operation_tombstones_admin on sync_operation_tombstones
  for all using (is_admin_context()) with check (is_admin_context());

alter table exportaciones_mantenimiento enable row level security;
alter table exportaciones_mantenimiento force row level security;
drop policy if exists exportaciones_mantenimiento_admin on exportaciones_mantenimiento;
create policy exportaciones_mantenimiento_admin on exportaciones_mantenimiento
  for all using (is_admin_context()) with check (is_admin_context());

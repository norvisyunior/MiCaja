-- MiCaja - compras de mercancía y su vínculo con caja (2026-12-20)
-- Migración aditiva: crea compras/compra_items, habilita el tipo `compra` en
-- movimientos_caja y enlaza cada movimiento con su compra.

select set_config('app.admin', 'true', false);

do $$ begin
  create table if not exists compras (
    id uuid primary key default gen_random_uuid(),
    empresa_id uuid not null references empresas(id) on delete cascade,
    usuario_id uuid not null,
    fecha timestamptz not null,
    forma_pago text not null
      constraint compras_forma_pago_check check (forma_pago in ('efectivo', 'digital')),
    total numeric(14,2) not null check (total > 0),
    version integer not null default 1,
    deleted_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (empresa_id, id),
    constraint compras_usuario_fk
      foreign key (empresa_id, usuario_id) references usuarios(empresa_id, id)
  );
exception when duplicate_object then null; end $$;

create index if not exists ix_compras_empresa_fecha
  on compras (empresa_id, fecha);

do $$ begin
  create table if not exists compra_items (
    id uuid primary key default gen_random_uuid(),
    empresa_id uuid not null references empresas(id) on delete cascade,
    compra_id uuid not null,
    producto_id uuid not null,
    nombre text not null check (char_length(nombre) between 1 and 120),
    cantidad integer not null check (cantidad > 0),
    costo_unitario numeric(14,2) not null check (costo_unitario > 0),
    costo_anterior numeric(14,2) check (costo_anterior >= 0),
    subtotal numeric(14,2) not null check (subtotal > 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (empresa_id, id),
    constraint compra_items_compra_fk
      foreign key (empresa_id, compra_id) references compras(empresa_id, id)
      on delete cascade,
    constraint compra_items_producto_fk
      foreign key (empresa_id, producto_id) references productos(empresa_id, id)
  );
exception when duplicate_object then null; end $$;

create index if not exists ix_compra_items_empresa_compra
  on compra_items (empresa_id, compra_id);

alter table compras enable row level security;
alter table compras force row level security;

drop policy if exists compras_tenant_select on compras;
create policy compras_tenant_select on compras
  for select using (empresa_id = current_tenant_id());

drop policy if exists compras_tenant_insert on compras;
create policy compras_tenant_insert on compras
  for insert with check (empresa_id = current_tenant_id());

drop policy if exists compras_tenant_update on compras;
create policy compras_tenant_update on compras
  for update using (empresa_id = current_tenant_id())
  with check (empresa_id = current_tenant_id());

drop policy if exists compras_admin on compras;
create policy compras_admin on compras
  for all using (is_admin_context()) with check (is_admin_context());

alter table compra_items enable row level security;
alter table compra_items force row level security;

drop policy if exists compra_items_tenant_select on compra_items;
create policy compra_items_tenant_select on compra_items
  for select using (empresa_id = current_tenant_id());

drop policy if exists compra_items_tenant_insert on compra_items;
create policy compra_items_tenant_insert on compra_items
  for insert with check (empresa_id = current_tenant_id());

drop policy if exists compra_items_tenant_update on compra_items;
create policy compra_items_tenant_update on compra_items
  for update using (empresa_id = current_tenant_id())
  with check (empresa_id = current_tenant_id());

drop policy if exists compra_items_admin on compra_items;
create policy compra_items_admin on compra_items
  for all using (is_admin_context()) with check (is_admin_context());

-- movimientos_caja: nuevo tipo `compra` y vínculo con la compra.
do $$ begin
  alter table movimientos_caja drop constraint if exists movimientos_caja_tipo_check;
  alter table movimientos_caja add constraint movimientos_caja_tipo_check
    check (tipo in ('entrada', 'retiro', 'gasto', 'otra_salida', 'compra'));
exception when duplicate_object then null; end $$;

alter table movimientos_caja
  add column if not exists compra_id uuid;

do $$ begin
  alter table movimientos_caja
    add constraint movimientos_caja_compra_fk
    foreign key (empresa_id, compra_id) references compras(empresa_id, id);
exception when duplicate_object then null; end $$;

create index if not exists ix_movimientos_caja_empresa_compra
  on movimientos_caja (empresa_id, compra_id);

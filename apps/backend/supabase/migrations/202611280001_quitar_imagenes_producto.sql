-- MiCaja — quitar fotos de producto: las imágenes se almacenaban como base64 en Postgres

select set_config('app.admin', 'true', false);

alter table productos drop column if exists imagen;

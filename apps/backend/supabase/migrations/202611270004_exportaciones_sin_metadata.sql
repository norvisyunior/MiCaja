-- MiCaja — quitar metadata de exportaciones: el token pasa a ser firmado y stateless

select set_config('app.admin', 'true', false);

drop table if exists exportaciones_mantenimiento;

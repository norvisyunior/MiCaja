import { once } from 'node:events';
import { createGzip } from 'node:zlib';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { Pool } from 'pg';
import { z } from 'zod';
import { uuidSchema } from '@micaja/shared';
import { env } from '../../config';
import { withAdmin } from '../../db';
import { requireAdmin } from '../../middleware/auth';
import { ApiError } from '../../middleware/errors';
import { asyncHandler } from '../../middleware/async-handler';
import { registrarAuditoria } from '../../services/auditoria';
import { estadoAlmacenamiento } from '../../services/almacenamiento';

type NombreTabla = 'auditoria' | 'sync_operations' | 'licencias_eventos';
type EstadoSync = 'aplicada' | 'rechazada';

interface ConfigTabla {
  fecha: 'created_at' | 'processed_at';
  conEstado: boolean;
}

interface Filtros {
  tabla: NombreTabla;
  hasta: string;
  empresaId?: string;
  estado?: EstadoSync;
}

const TABLAS: Record<NombreTabla, ConfigTabla> = {
  auditoria: { fecha: 'created_at', conEstado: false },
  sync_operations: { fecha: 'processed_at', conEstado: true },
  licencias_eventos: { fecha: 'created_at', conEstado: false },
};

const directPool = new Pool({
  connectionString: env.DIRECT_URL ?? env.DATABASE_URL,
  max: 2,
  ssl: env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined,
});

const filtrosSchema = z.object({
  tabla: z.enum(['auditoria', 'sync_operations', 'licencias_eventos']),
  hasta: z.string().datetime().optional(),
  empresaId: uuidSchema.optional(),
  estado: z.enum(['aplicada', 'rechazada']).optional(),
});

const limpiarSchema = filtrosSchema.extend({
  exportToken: z.string().min(1).max(2000),
  confirmacion: z.string().min(1).max(120),
});

const DIAS_POR_DEFECTO = 30;
const LOTE = 5000;

export const adminMantenimientoRouter = Router();

adminMantenimientoRouter.use(requireAdmin);

function firmaFiltros(filtros: Filtros): string {
  return JSON.stringify({
    empresaId: filtros.empresaId ?? null,
    estado: filtros.estado ?? null,
    hasta: filtros.hasta,
    tabla: filtros.tabla,
  });
}

function canonizar(datos: z.infer<typeof filtrosSchema>): Filtros {
  return {
    tabla: datos.tabla,
    hasta: datos.hasta ?? new Date(Date.now() - DIAS_POR_DEFECTO * 86_400_000).toISOString(),
    ...(datos.empresaId ? { empresaId: datos.empresaId } : {}),
    ...(datos.estado ? { estado: datos.estado } : {}),
  };
}

interface DatosTokenExport {
  kind: 'mantenimiento_export';
  tabla: NombreTabla;
  filtros: Filtros;
  admin_id: string;
}

function crearTokenExport(filtros: Filtros, adminId: string): string {
  return jwt.sign(
    { kind: 'mantenimiento_export', tabla: filtros.tabla, filtros, admin_id: adminId },
    env.JWT_SECRET,
    { expiresIn: '24h' }
  );
}

function verificarTokenExport(token: string, adminId: string): Filtros {
  let datos: DatosTokenExport;
  try {
    datos = jwt.verify(token, env.JWT_SECRET) as DatosTokenExport;
  } catch {
    throw new ApiError(
      409,
      'EXPORT_INVALIDO',
      'El enlace de exportación no es válido o venció. Genera uno nuevo.'
    );
  }
  if (datos.kind !== 'mantenimiento_export' || datos.admin_id !== adminId) {
    throw new ApiError(409, 'EXPORT_INVALIDO', 'El enlace de exportación no corresponde.');
  }
  return datos.filtros;
}

function condiciones(filtros: Filtros, config: ConfigTabla, alias = ''): {
  sql: string;
  parametros: unknown[];
} {
  const parametros: unknown[] = [];
  const prefijo = alias ? `${alias}.` : '';
  const partes = [`${prefijo}${config.fecha} < $${parametros.length + 1}`];
  parametros.push(filtros.hasta);

  if (filtros.empresaId) {
    parametros.push(filtros.empresaId);
    partes.push(`${prefijo}empresa_id = $${parametros.length}`);
  }

  if (config.conEstado) {
    const estados: EstadoSync[] = filtros.estado ? [filtros.estado] : ['aplicada', 'rechazada'];
    const marcadores = estados.map((estado) => {
      parametros.push(estado);
      return `$${parametros.length}`;
    });
    partes.push(`${prefijo}estado in (${marcadores.join(', ')})`);
  }

  return { sql: partes.join(' and '), parametros };
}

async function exigirSuperadmin(req: Parameters<typeof requireAdmin>[0]): Promise<void> {
  const id = req.admin?.id;
  if (!id) throw new ApiError(401, 'NO_AUTORIZADO');
  const fila = await withAdmin((client) =>
    client.query<{ rol: string }>(
      `select rol::text as rol from admin_usuarios where id = $1`,
      [id]
    )
  );
  if (!fila.rowCount || fila.rows[0].rol !== 'superadmin') {
    throw new ApiError(403, 'SUPERADMIN_REQUERIDO');
  }
}

adminMantenimientoRouter.get(
  '/tablas',
  asyncHandler(async (req, res) => {
    await exigirSuperadmin(req);
    const estado = await withAdmin(async (client) => {
      const resultado: Array<{
        tabla: NombreTabla;
        filas: number;
        elegibles: number;
        tamano: string;
        antigua: string | null;
      }> = [];

      for (const nombre of Object.keys(TABLAS) as NombreTabla[]) {
        const config = TABLAS[nombre];
        const general = await client.query<{ filas: number; antigua: Date | null }>(
          `select count(*)::int as filas, min(${config.fecha}) as antigua from ${nombre}`
        );
        const tamano = await client.query<{ tamano: string }>(
          `select pg_size_pretty(pg_total_relation_size($1::regclass)) as tamano`,
          [`public.${nombre}`]
        );
        const { sql, parametros } = condiciones(canonizar({ tabla: nombre }), config, 't');
        const elegibles = await client.query<{ filas: number }>(
          `select count(*)::int as filas from ${nombre} t where ${sql}`,
          parametros
        );
        resultado.push({
          tabla: nombre,
          filas: general.rows[0].filas,
          elegibles: elegibles.rows[0].filas,
          tamano: tamano.rows[0].tamano,
          antigua: general.rows[0].antigua?.toISOString() ?? null,
        });
      }

      return {
        tablas: resultado,
        resumen: await estadoAlmacenamiento(client),
      };
    });

    res.json(estado);
  })
);

adminMantenimientoRouter.post(
  '/vista-previa',
  asyncHandler(async (req, res) => {
    await exigirSuperadmin(req);
    const filtros = canonizar(filtrosSchema.parse(req.body));
    const config = TABLAS[filtros.tabla];
    const { sql, parametros } = condiciones(filtros, config, 't');
    const vista = await withAdmin((client) =>
      client.query<{ filas: number; bytes: string }>(
        `select count(*)::int as filas,
                coalesce(sum(pg_column_size(t)), 0)::bigint::text as bytes
         from ${filtros.tabla} t
         where ${sql}`,
        parametros
      )
    );
    res.json({
      tabla: filtros.tabla,
      hasta: filtros.hasta,
      empresaId: filtros.empresaId ?? null,
      estado: filtros.estado ?? null,
      filas: vista.rows[0].filas,
      bytes: Number(vista.rows[0].bytes),
    });
  })
);

adminMantenimientoRouter.post(
  '/exportar',
  asyncHandler(async (req, res) => {
    await exigirSuperadmin(req);
    const filtros = canonizar(filtrosSchema.parse(req.body));
    const config = TABLAS[filtros.tabla];
    const exportToken = crearTokenExport(filtros, String(req.admin?.id ?? ''));

    const filas = await withAdmin(async (client) => {
      const { sql, parametros } = condiciones(filtros, config, 't');
      const conteo = await client.query<{ filas: number }>(
        `select count(*)::int as filas from ${filtros.tabla} t where ${sql}`,
        parametros
      );
      return conteo.rows[0].filas;
    });

    const nombreArchivo = `${filtros.tabla}-${new Date().toISOString().slice(0, 10)}.jsonl.gz`;
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-Token', exportToken);

    const gzip = createGzip();
    gzip.pipe(res);
    gzip.write(
      `${JSON.stringify({
        tipo: 'metadata',
        tabla: filtros.tabla,
        filtros,
        filas,
        exportado_en: new Date().toISOString(),
      })}\n`
    );

    await withAdmin(async (client) => {
      let ultimo: string | null = null;
      for (;;) {
        const parametros: unknown[] = [];
        const partes: string[] = [];
        const base = condiciones(filtros, config, 't');
        parametros.push(...base.parametros);
        partes.push(base.sql);
        if (ultimo !== null) {
          parametros.push(ultimo);
          partes.push(`t.id > $${parametros.length}`);
        }
        const lote = await client.query<{ fila: unknown }>(
          `select to_jsonb(t) as fila
           from ${filtros.tabla} t
           where ${partes.join(' and ')}
           order by t.id asc
           limit ${LOTE}`,
          parametros
        );
        if (!lote.rowCount) break;
        for (const fila of lote.rows) {
          if (!gzip.write(`${JSON.stringify(fila.fila)}\n`)) await once(gzip, 'drain');
        }
        ultimo = String(
          (lote.rows[lote.rows.length - 1] as { fila: Record<string, unknown> }).fila.id
        );
        if (lote.rowCount < LOTE) break;
      }
    });

    gzip.end();
  })
);

adminMantenimientoRouter.post(
  '/limpiar',
  asyncHandler(async (req, res) => {
    await exigirSuperadmin(req);
    const datos = limpiarSchema.parse(req.body);
    const filtros = canonizar(datos);
    if (datos.confirmacion !== filtros.tabla) {
      throw new ApiError(
        409,
        'CONFIRMACION_INVALIDA',
        `Escribe «${filtros.tabla}» para confirmar.`
      );
    }

    const exportFiltros = verificarTokenExport(
      datos.exportToken,
      String(req.admin?.id ?? '')
    );
    if (firmaFiltros(exportFiltros) !== firmaFiltros(filtros)) {
      throw new ApiError(409, 'FILTROS_DISTINTOS', 'Exporta de nuevo con estos filtros.');
    }

    const config = TABLAS[filtros.tabla];
    const { sql, parametros } = condiciones(filtros, config);

    const eliminadas = await withAdmin(async (client) => {
      if (filtros.tabla === 'sync_operations') {
        await client.query(
          `insert into sync_operation_tombstones
             (empresa_id, operation_id, dispositivo_id, estado)
           select empresa_id, operation_id, dispositivo_id, estado::text
           from sync_operations
           where ${sql}
           on conflict (empresa_id, operation_id) do nothing`,
          parametros
        );
      }

      let total = 0;
      for (;;) {
        const borrado = await client.query(
          `delete from ${filtros.tabla}
           where id in (
             select id from ${filtros.tabla}
             where ${sql}
             order by id
             limit ${LOTE}
           )`,
          parametros
        );
        const cantidad = borrado.rowCount ?? 0;
        total += cantidad;
        if (cantidad < LOTE) break;
      }

      await registrarAuditoria(client, {
        empresaId: null,
        actorTipo: 'admin',
        actorId: req.admin?.id,
        accion: 'mantenimiento.limpieza',
        entidad: filtros.tabla,
        payload: { filas: total, filtros },
        ip: req.ip,
      });
      return total;
    });

    let vacuum = true;
    try {
      await directPool.query(`vacuum (full, analyze) ${filtros.tabla}`);
    } catch {
      vacuum = false;
    }

    res.json({ eliminadas, vacuum });
  })
);

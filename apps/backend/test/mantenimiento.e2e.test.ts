import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config';
import { withAdmin } from '../src/db';

const ejecutar = Boolean(process.env.DATABASE_URL && process.env.LICENSE_PRIVATE_KEY);

describe.skipIf(!ejecutar)('mantenimiento manual del historial', () => {
  const app = createApp();
  const sufijo = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const email = `mantenimiento-${sufijo}@test.local`;
  const password = 'ClaveSegura123';
  const operadorEmail = `operador-${sufijo}@test.local`;
  const operadorPassword = 'ClaveSegura123';

  const ids = {
    auditoriaVieja: crypto.randomUUID(),
    auditoriaReciente: crypto.randomUUID(),
    syncVieja: crypto.randomUUID(),
    syncReciente: crypto.randomUUID(),
  };

  let adminId = '';
  let operadorId = '';
  let token = '';
  let tokenOperador = '';
  let empresaId = '';
  let licenciaId = '';
  let dispositivoId = '';

  function autorizacion(valor = token) {
    return { Authorization: `Bearer ${valor}` };
  }

  function hace30Dias() {
    return new Date(Date.now() - 30 * 86_400_000).toISOString();
  }

  function hace40Dias() {
    return new Date(Date.now() - 40 * 86_400_000).toISOString();
  }

  async function exportar(filtros: Record<string, unknown>) {
    return request(app)
      .post('/api/admin/mantenimiento/exportar')
      .set(autorizacion())
      .send(filtros)
      .buffer(true)
      .parse((respuesta, callback) => {
        const partes: Buffer[] = [];
        respuesta.on('data', (parte: Buffer) => partes.push(parte));
        respuesta.on('end', () => callback(null, Buffer.concat(partes)));
      });
  }

  async function limpiar(filtros: Record<string, unknown>, exportToken: string, confirmacion: string) {
    return request(app)
      .post('/api/admin/mantenimiento/limpiar')
      .set(autorizacion())
      .send({ ...filtros, exportToken, confirmacion });
  }

  beforeAll(async () => {
    if (!ejecutar) return;

    const hash = await bcrypt.hash(password, 4);
    const hashOperador = await bcrypt.hash(operadorPassword, 4);
    const administradores = await withAdmin((client) =>
      client.query<{ id: string }>(
        `insert into admin_usuarios (email, nombre, password_hash, rol)
         values ($1, 'Admin Mantenimiento', $2, 'superadmin'),
                ($3, 'Operador Mantenimiento', $4, 'operador')
         returning id`,
        [email, hash, operadorEmail, hashOperador]
      )
    );
    adminId = administradores.rows[0].id;
    operadorId = administradores.rows[1].id;

    const login = await request(app).post('/api/admin/auth/login').send({ email, password });
    token = login.body.token as string;
    const loginOperador = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: operadorEmail, password: operadorPassword });
    tokenOperador = loginOperador.body.token as string;

    const creada = await request(app)
      .post('/api/admin/empresas')
      .set(autorizacion())
      .send({
        nombre: `Empresa Mantenimiento ${sufijo}`,
        propietario: 'QA Mantenimiento',
        planCodigo: 'basico',
      });
    empresaId = creada.body.empresa.id as string;

    const licencia = await withAdmin((client) =>
      client.query<{ id: string }>(
        `select id from licencias where empresa_id = $1`,
        [empresaId]
      )
    );
    licenciaId = licencia.rows[0].id;

    const dispositivo = await withAdmin((client) =>
      client.query<{ id: string }>(
        `insert into dispositivos (empresa_id, nombre, plataforma, fingerprint)
         values ($1, 'Terminal mantenimiento', 'android', $2)
         returning id`,
        [empresaId, `fp-mantenimiento-${sufijo}`]
      )
    );
    dispositivoId = dispositivo.rows[0].id;

    const antigua = hace40Dias();
    await withAdmin(async (client) => {
      await client.query(
        `insert into categorias (empresa_id, nombre) values ($1, $2)`,
        [empresaId, `Categoría ${sufijo}`]
      );
      await client.query(
        `insert into auditoria
           (empresa_id, actor_tipo, accion, entidad, entidad_id, payload, created_at)
         values ($1, 'admin', 'prueba.vieja', 'pruebas', $2, '{}'::jsonb, $3),
                ($1, 'admin', 'prueba.reciente', 'pruebas', $4, '{}'::jsonb, now())`,
        [empresaId, ids.auditoriaVieja, antigua, ids.auditoriaReciente]
      );
      await client.query(
        `insert into sync_operations
           (empresa_id, dispositivo_id, operation_id, tipo, payload, estado, processed_at, created_at)
         values ($1, $2, $3, 'venta', $4, 'aplicada', $5, $5),
                ($1, $2, $6, 'venta', $4, 'aplicada', now(), now())`,
        [
          empresaId,
          dispositivoId,
          ids.syncVieja,
          JSON.stringify({ total: 1 }),
          antigua,
          ids.syncReciente,
        ]
      );
      await client.query(
        `insert into licencias_eventos (empresa_id, licencia_id, tipo, payload, created_at)
         values ($1, $2, 'creada', '{}'::jsonb, $3),
                ($1, $2, 'creada', '{}'::jsonb, now())`,
        [empresaId, licenciaId, antigua]
      );
    });
  });

  afterAll(async () => {
    if (!ejecutar) return;
    await withAdmin(async (client) => {
      await client.query(`delete from auditoria where empresa_id = $1`, [empresaId]);
      await client.query(
        `delete from auditoria where actor_id in ($1, $2) and accion = 'mantenimiento.limpieza'`,
        [adminId, operadorId]
      );
      await client.query(`delete from empresas where id = $1`, [empresaId]);
      await client.query(`delete from admin_usuarios where id in ($1, $2)`, [adminId, operadorId]);
    });
  });

  it('muestra métricas y vista previa solo para superadministradores', async () => {
    const rechazado = await request(app)
      .get('/api/admin/mantenimiento/tablas')
      .set(autorizacion(tokenOperador));
    expect(rechazado.status).toBe(403);
    expect(rechazado.body.error).toBe('SUPERADMIN_REQUERIDO');

    const metricas = await request(app)
      .get('/api/admin/mantenimiento/tablas')
      .set(autorizacion());
    expect(metricas.status).toBe(200);
    expect(metricas.body.tablas).toHaveLength(3);
    expect(metricas.body.resumen.bytes).toBeGreaterThan(0);
    expect(metricas.body.resumen.limite_bytes).toBe(1024 ** 3);
    expect(metricas.body.resumen.usado_pct).toBeGreaterThan(0);

    const resumen = await request(app).get('/api/admin/resumen').set(autorizacion());
    expect(resumen.status).toBe(200);
    expect(resumen.body.almacenamiento.bytes).toBeGreaterThan(0);
    expect(resumen.body.almacenamiento.actualizado_en).toBeTruthy();

    const vista = await request(app)
      .post('/api/admin/mantenimiento/vista-previa')
      .set(autorizacion())
      .send({ tabla: 'auditoria', hasta: hace30Dias(), empresaId });
    expect(vista.status).toBe(200);
    expect(vista.body.filas).toBeGreaterThanOrEqual(1);
    expect(vista.body.bytes).toBeGreaterThan(0);
  });

  it('exige export válido y confirmación exacta', async () => {
    const filtros = { tabla: 'auditoria', hasta: hace30Dias(), empresaId };
    const sinExport = await limpiar(filtros, crypto.randomUUID(), 'auditoria');
    expect(sinExport.status).toBe(409);
    expect(sinExport.body.error).toBe('EXPORT_INVALIDO');

    const exportado = await exportar(filtros);
    expect(exportado.status).toBe(200);
    const exportToken = exportado.headers['x-export-token'] as string;
    expect(exportToken).toBeTruthy();
    expect(exportado.body.length).toBeGreaterThan(0);

    const incorrecto = await limpiar(filtros, exportToken, 'otra tabla');
    expect(incorrecto.status).toBe(409);
    expect(incorrecto.body.error).toBe('CONFIRMACION_INVALIDA');

    const otrosFiltros = {
      ...filtros,
      hasta: new Date(Date.now() - 31 * 86_400_000).toISOString(),
    };
    const distinto = await limpiar(otrosFiltros, exportToken, 'auditoria');
    expect(distinto.status).toBe(409);
    expect(distinto.body.error).toBe('FILTROS_DISTINTOS');
  });

  it('exporta y limpia auditoría sin tocar datos del negocio', async () => {
    const filtros = { tabla: 'auditoria', hasta: hace30Dias(), empresaId };
    const antes = await withAdmin(async (client) => {
      const categorias = await client.query<{ n: number }>(
        `select count(*)::int as n from categorias where empresa_id = $1`,
        [empresaId]
      );
      const dispositivos = await client.query<{ n: number }>(
        `select count(*)::int as n from dispositivos where empresa_id = $1`,
        [empresaId]
      );
      return { categorias: categorias.rows[0].n, dispositivos: dispositivos.rows[0].n };
    });

    const exportado = await exportar(filtros);
    const exportToken = exportado.headers['x-export-token'] as string;
    const respuesta = await limpiar(filtros, exportToken, 'auditoria');
    expect(respuesta.status).toBe(200);
    expect(respuesta.body.eliminadas).toBeGreaterThanOrEqual(1);

    const despues = await withAdmin(async (client) => {
      const vieja = await client.query<{ n: number }>(
        `select count(*)::int as n from auditoria where entidad_id = $1`,
        [ids.auditoriaVieja]
      );
      const reciente = await client.query<{ n: number }>(
        `select count(*)::int as n from auditoria where entidad_id = $1`,
        [ids.auditoriaReciente]
      );
      const categorias = await client.query<{ n: number }>(
        `select count(*)::int as n from categorias where empresa_id = $1`,
        [empresaId]
      );
      const dispositivos = await client.query<{ n: number }>(
        `select count(*)::int as n from dispositivos where empresa_id = $1`,
        [empresaId]
      );
      return {
        vieja: vieja.rows[0].n,
        reciente: reciente.rows[0].n,
        categorias: categorias.rows[0].n,
        dispositivos: dispositivos.rows[0].n,
      };
    });

    expect(despues.vieja).toBe(0);
    expect(despues.reciente).toBe(1);
    expect(despues.categorias).toBe(antes.categorias);
    expect(despues.dispositivos).toBe(antes.dispositivos);
  });

  it('crea tumbas al limpiar sincronización', async () => {
    const filtros = { tabla: 'sync_operations', hasta: hace30Dias(), empresaId };
    const exportado = await exportar(filtros);
    const exportToken = exportado.headers['x-export-token'] as string;
    const respuesta = await limpiar(filtros, exportToken, 'sync_operations');
    expect(respuesta.status).toBe(200);
    expect(respuesta.body.eliminadas).toBeGreaterThanOrEqual(1);

    const estado = await withAdmin(async (client) => {
      const vieja = await client.query<{ n: number }>(
        `select count(*)::int as n from sync_operations where operation_id = $1`,
        [ids.syncVieja]
      );
      const reciente = await client.query<{ n: number }>(
        `select count(*)::int as n from sync_operations where operation_id = $1`,
        [ids.syncReciente]
      );
      const tumba = await client.query<{ estado: string }>(
        `select estado from sync_operation_tombstones
         where empresa_id = $1 and operation_id = $2`,
        [empresaId, ids.syncVieja]
      );
      return {
        vieja: vieja.rows[0].n,
        reciente: reciente.rows[0].n,
        tumba: tumba.rows[0]?.estado ?? null,
      };
    });

    expect(estado.vieja).toBe(0);
    expect(estado.reciente).toBe(1);
    expect(estado.tumba).toBe('aplicada');
  });

  it('limpia eventos de licencia y conserva la licencia', async () => {
    const filtros = { tabla: 'licencias_eventos', hasta: hace30Dias(), empresaId };
    const exportado = await exportar(filtros);
    const exportToken = exportado.headers['x-export-token'] as string;
    const respuesta = await limpiar(filtros, exportToken, 'licencias_eventos');
    expect(respuesta.status).toBe(200);

    const estado = await withAdmin(async (client) => {
      const viejo = await client.query<{ n: number }>(
        `select count(*)::int as n from licencias_eventos
         where empresa_id = $1 and created_at < $2`,
        [empresaId, hace30Dias()]
      );
      const licencia = await client.query<{ n: number }>(
        `select count(*)::int as n from licencias where id = $1`,
        [licenciaId]
      );
      return { viejo: viejo.rows[0].n, licencia: licencia.rows[0].n };
    });

    expect(estado.viejo).toBe(0);
    expect(estado.licencia).toBe(1);
  });

  it(' Usa la clave de licencia del entorno de prueba', () => {
    expect(env.LICENSE_PRIVATE_KEY).toBeTruthy();
  });
});

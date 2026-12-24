import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeLicenseToken, LICENSE_FEATURES } from '@micaja/shared';
import { createApp } from '../src/app';
import { env } from '../src/config';
import { withAdmin } from '../src/db';
import { verificarLicenciaConClave } from '../src/services/licencias';

const ejecutar = Boolean(process.env.DATABASE_URL && process.env.LICENSE_PRIVATE_KEY);

function hashPin(pin: string): string {
  const sha256 = (valor: string) => crypto.createHash('sha256').update(valor).digest('hex');
  const salt = crypto.randomBytes(16).toString('hex');
  let hash = sha256(`${salt}:${pin}`);
  for (let i = 0; i < 1000; i += 1) {
    hash = sha256(`${salt}${hash}`);
  }
  return `sha256it$1000$${salt}$${hash}`;
}

describe.skipIf(!ejecutar)('flujo E2E de activación y sincronización', () => {
  const app = createApp();
  const sufijo = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const email = `e2e-${sufijo}@test.local`;
  const password = 'ClaveSegura123';
  const ids = {
    usuario: crypto.randomUUID(),
    categoria: crypto.randomUUID(),
    producto: crypto.randomUUID(),
    turno: crypto.randomUUID(),
    ventaLocal: crypto.randomUUID(),
    movimiento: crypto.randomUUID(),
  };

  let adminId = '';
  let empresaId = '';
  let empresaRegistroId = '';
  let empresaCruzadaId = '';
  let empresaPanelId = '';
  let deviceId = '';
  let deviceToken = '';
  let codigoActivacion = '';

  beforeAll(async () => {
    if (!ejecutar) return;

    const hash = await bcrypt.hash(password, 4);
    const admin = await withAdmin((client) =>
      client.query<{ id: string }>(
        `insert into admin_usuarios (email, nombre, password_hash, rol)
         values ($1, 'Admin E2E', $2, 'superadmin')
         returning id`,
        [email, hash]
      )
    );
    adminId = admin.rows[0].id;
  });

  afterAll(async () => {
    if (!ejecutar) return;

    if (empresaId) {
      await withAdmin((client) =>
        client.query(`delete from empresas where id = $1`, [empresaId])
      );
    }
    if (empresaRegistroId) {
      await withAdmin((client) =>
        client.query(`delete from empresas where id = $1`, [empresaRegistroId])
      );
    }
    if (empresaCruzadaId) {
      await withAdmin((client) =>
        client.query(`delete from empresas where id = $1`, [empresaCruzadaId])
      );
    }
    if (empresaPanelId) {
      await withAdmin((client) =>
        client.query(`delete from empresas where id = $1`, [empresaPanelId])
      );
    }
    if (adminId) {
      await withAdmin((client) =>
        client.query(`delete from admin_usuarios where id = $1`, [adminId])
      );
    }
  });

  it('crea empresa, activa dispositivo, sincroniza venta y stock', async () => {
    const login = await request(app)
      .post('/api/admin/auth/login')
      .send({ email, password });
    expect(login.status).toBe(200);
    const adminToken = login.body.token as string;

    const crear = await request(app)
      .post('/api/admin/empresas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nombre: `Empresa E2E ${sufijo}`,
        propietario: 'Propietario E2E',
        planCodigo: 'pro',
      });
    expect(crear.status).toBe(201);
    empresaId = crear.body.empresa.id;
    codigoActivacion = crear.body.codigoActivacion;
    expect(codigoActivacion).toMatch(/^MICAJA-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const activar = await request(app).post('/api/activar').send({
      codigo: codigoActivacion,
      fingerprint: `fingerprint-${sufijo}`,
      nombre: 'Caja E2E',
      plataforma: 'android',
      appVersion: '1.0.0',
    });
    expect(activar.status).toBe(201);
    deviceToken = activar.body.token;
    deviceId = activar.body.dispositivo.id;

    const privada = crypto.createPrivateKey({
      key: Buffer.from(env.LICENSE_PRIVATE_KEY!, 'base64'),
      format: 'der',
      type: 'pkcs8',
    });
    const publica = crypto
      .createPublicKey(privada)
      .export({ format: 'der', type: 'spki' })
      .toString('base64');

    expect(verificarLicenciaConClave(activar.body.licencia, publica)).toBe(true);
    expect(decodeLicenseToken(activar.body.licencia).deviceId).toBeNull();

    const reactivar = await request(app).post('/api/activar').send({
      codigo: codigoActivacion,
      fingerprint: `fingerprint-${sufijo}`,
      nombre: 'Caja E2E',
      plataforma: 'android',
      appVersion: '1.0.0',
    });
    expect(reactivar.status).toBe(201);
    expect(reactivar.body.dispositivo.id).toBe(deviceId);
    expect(verificarLicenciaConClave(reactivar.body.licencia, publica)).toBe(true);

    const licenciaActivada = await request(app)
      .get(`/api/admin/licencias/${crear.body.licencia.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(licenciaActivada.status).toBe(200);
    expect(licenciaActivada.body.licencia.codigo_usado_en).toBeTruthy();

    const ahora = new Date().toISOString();
    const operaciones = [
      {
        operationId: crypto.randomUUID(),
        tipo: 'usuario_upsert',
        timestamp: Date.now(),
        payload: {
          id: ids.usuario,
          nombre: 'Cajero E2E',
          usuario: `cajero${sufijo}`,
          rol: 'dependiente',
          activo: true,
          version: 1,
        },
      },
      {
        operationId: crypto.randomUUID(),
        tipo: 'categoria_upsert',
        timestamp: Date.now(),
        payload: {
          id: ids.categoria,
          nombre: 'Bebidas',
          color: '#0EA5E9',
          orden: 0,
          activo: true,
          version: 1,
        },
      },
      {
        operationId: crypto.randomUUID(),
        tipo: 'producto_upsert',
        timestamp: Date.now(),
        payload: {
          id: ids.producto,
          categoriaId: ids.categoria,
          nombre: 'Café E2E',
          precio: 10,
          emoji: '☕',
          color: '#0EA5E9',
          orden: 0,
          activo: true,
          stockMinimo: 2,
          version: 1,
        },
      },
      {
        operationId: crypto.randomUUID(),
        tipo: 'movimiento_inventario',
        timestamp: Date.now(),
        payload: {
          movimientoId: ids.movimiento,
          productoId: ids.producto,
          tipo: 'inicial',
          cantidad: 20,
        },
      },
      {
        operationId: crypto.randomUUID(),
        tipo: 'turno_apertura',
        timestamp: Date.now(),
        payload: {
          turnoId: ids.turno,
          usuarioId: ids.usuario,
          apertura: ahora,
          fondoInicial: 0,
          desglose: {},
        },
      },
      {
        operationId: crypto.randomUUID(),
        tipo: 'venta',
        timestamp: Date.now(),
        payload: {
          localId: ids.ventaLocal,
          usuarioId: ids.usuario,
          turnoId: ids.turno,
          fechaCliente: ahora,
          subtotal: 20,
          descuentoPct: 0,
          total: 20,
          formaPago: 'efectivo',
          montoEfectivo: 20,
          montoDigital: 0,
          items: [
            {
              productoId: ids.producto,
              nombre: 'Café E2E',
              precioUnitario: 10,
              cantidad: 2,
              subtotal: 20,
            },
          ],
        },
      },
      {
        operationId: crypto.randomUUID(),
        tipo: 'turno_cierre',
        timestamp: Date.now(),
        payload: {
          turnoId: ids.turno,
          cierre: ahora,
          ventasCount: 1,
          totalEsperado: 20,
          desglose: { efectivo: 20 },
          dineroReal: 20,
          diferencia: 0,
        },
      },
      {
        operationId: crypto.randomUUID(),
        tipo: 'settings_upsert',
        timestamp: Date.now(),
        payload: { clave: 'moneda', valor: 'CUP', version: 1 },
      },
    ];

    const push = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({ deviceId, operations: operaciones });

    expect(push.status).toBe(200);
    expect(push.body.results).toHaveLength(operaciones.length);
    for (const resultado of push.body.results) {
      expect(resultado.estado, resultado.error).toBe('aplicada');
    }

    const resultadoVenta = push.body.results.find(
      (fila: { operationId: string }) => fila.operationId === operaciones[5].operationId
    );
    expect(resultadoVenta.resultado.numero).toBe(1);
    expect(resultadoVenta.resultado.total).toBe(20);

    const pull = await request(app)
      .get('/api/sync/pull')
      .query({ deviceId, since: new Date(0).toISOString() })
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(pull.status).toBe(200);

    const producto = pull.body.cambios.find(
      (cambio: { tipo: string; id: string }) =>
        cambio.tipo === 'producto' && cambio.id === ids.producto
    );
    expect(producto.data.stock).toBe(18);

    const setting = pull.body.cambios.find(
      (cambio: { tipo: string; id: string }) =>
        cambio.tipo === 'setting' && cambio.id === 'moneda'
    );
    expect(setting.data.valor).toBe('CUP');
    expect(pull.body.licencia.estado).toBe('activa');

    // El pull también entrega el historial de operación: sin turnos ni ventas,
    // un dispositivo nuevo o que cambió de negocio vería la caja vacía.
    const turno = pull.body.cambios.find(
      (cambio: { tipo: string; id: string }) =>
        cambio.tipo === 'turno' && cambio.id === ids.turno
    );
    expect(turno).toBeTruthy();
    expect(turno.data.estado).toBe('cerrado');
    expect(turno.data.ventasCount).toBe(1);
    expect(turno.data.totalEsperado).toBe(20);
    expect(turno.data.diferencia).toBe(0);

    const venta = pull.body.cambios.find(
      (cambio: { tipo: string; id: string }) =>
        cambio.tipo === 'venta' && cambio.data.localId === ids.ventaLocal
    );
    expect(venta).toBeTruthy();
    expect(venta.data.numero).toBe(1);
    expect(venta.data.total).toBe(20);
    expect(venta.data.anulada).toBe(false);
    expect(venta.data.turnoId).toBe(ids.turno);
    expect(venta.data.items).toHaveLength(1);
    expect(venta.data.items[0].nombre).toBe('Café E2E');
    expect(venta.data.items[0].cantidad).toBe(2);
    expect(venta.data.items[0].subtotal).toBe(20);

    const repetida = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({
        deviceId,
        operations: [
          {
            ...operaciones[5],
            operationId: crypto.randomUUID(),
          },
        ],
      });
    expect(repetida.status).toBe(200);
    expect(repetida.body.results[0].estado).toBe('aplicada');
    expect(repetida.body.results[0].resultado.idempotente).toBe(true);
    expect(repetida.body.results[0].resultado.numero).toBe(1);

    const mismaOperacion = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({ deviceId, operations: [operaciones[5]] });
    expect(mismaOperacion.status).toBe(200);
    expect(mismaOperacion.body.results[0].resultado.numero).toBe(1);

    const stock = await withAdmin((client) =>
      client.query<{ stock_actual: string }>(
        `select stock_actual from productos where id = $1`,
        [ids.producto]
      )
    );
    expect(Number(stock.rows[0].stock_actual)).toBe(18);

    const ventas = await withAdmin((client) =>
      client.query<{ total: number }>(
        `select count(*)::int as total from ventas where empresa_id = $1`,
        [empresaId]
      )
    );
    expect(ventas.rows[0].total).toBe(1);

    const movimientos = await withAdmin((client) =>
      client.query<{ total: number }>(
        `select count(*)::int as total from movimientos_inventario where empresa_id = $1`,
        [empresaId]
      )
    );
    expect(movimientos.rows[0].total).toBe(2);

    const licencia = await request(app)
      .get('/api/device/licencia')
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(licencia.status).toBe(200);
    expect(licencia.body.estado).toBe('activa');
    // La reactivación re-firma la licencia y queda guardada; ese es el
    // token que el dispositivo debe recibir (el de la primera activación
    // deja de ser válido al reemitir).
    expect(licencia.body.token).toBe(reactivar.body.licencia);

    const anulacion = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({
        deviceId,
        operations: [
          {
            operationId: crypto.randomUUID(),
            tipo: 'anulacion',
            timestamp: Date.now(),
            payload: {
              ventaId: ids.ventaLocal,
              usuarioId: ids.usuario,
              motivo: 'Prueba E2E',
            },
          },
        ],
      });
    expect(anulacion.status).toBe(200);
    expect(anulacion.body.results[0].estado).toBe('aplicada');

    const stockAnulado = await withAdmin((client) =>
      client.query<{ stock_actual: string }>(
        `select stock_actual from productos where id = $1`,
        [ids.producto]
      )
    );
    expect(Number(stockAnulado.rows[0].stock_actual)).toBe(20);

    const movimientosAnulacion = await withAdmin((client) =>
      client.query<{ total: number }>(
        `select count(*)::int as total from movimientos_inventario where empresa_id = $1`,
        [empresaId]
      )
    );
    expect(movimientosAnulacion.rows[0].total).toBe(3);

    // La anulación también viaja en el pull: el historial de otro dispositivo
    // debe mostrar la venta como anulada, no como ingreso vigente.
    const pullAnulada = await request(app)
      .get('/api/sync/pull')
      .query({ deviceId, since: new Date(0).toISOString() })
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(pullAnulada.status).toBe(200);
    const ventaAnulada = pullAnulada.body.cambios.find(
      (cambio: { tipo: string; id: string }) =>
        cambio.tipo === 'venta' && cambio.data.localId === ids.ventaLocal
    );
    expect(ventaAnulada).toBeTruthy();
    expect(ventaAnulada.data.anulada).toBe(true);
    expect(ventaAnulada.data.motivoAnulacion).toBe('Prueba E2E');

    // Paginación sin pérdidas: muchas filas pueden compartir `updated_at`
    // (un seed las inserta con el mismo `now()`). El cursor compuesto
    // `(updated_at, id)` debe entregarlas todas al recorrer las páginas.
    const idsLote = Array.from({ length: 7 }, () => crypto.randomUUID());
    const instanteLote = new Date().toISOString();
    await withAdmin((client) =>
      client.query(
        `insert into productos
           (id, empresa_id, nombre, precio, stock_actual, updated_at)
         select id, $2, 'Lote', 1, 0, $3::timestamptz
         from unnest($1::uuid[]) as id`,
        [idsLote, empresaId, instanteLote]
      )
    );

    const vistos = new Set<string>();
    let cursor: string | undefined;
    let paginas = 0;
    let quedan = true;
    while (quedan && paginas < 50) {
      const pagina = await request(app)
        .get('/api/sync/pull')
        .query({ deviceId, cursor, limit: 3 })
        .set('Authorization', `Bearer ${deviceToken}`);
      expect(pagina.status).toBe(200);
      for (const cambio of pagina.body.cambios) {
        if (cambio.tipo === 'producto') vistos.add(cambio.id);
      }
      quedan = pagina.body.hayMas === true;
      cursor = pagina.body.cursor ?? cursor;
      paginas += 1;
    }
    expect(quedan).toBe(false);
    for (const id of idsLote) {
      expect(vistos.has(id)).toBe(true);
    }

    // El upsert de producto lleva stock absoluto (ya compensado en el cliente)
    // y debe pisar el stock del servidor. Protege el contrato: si el schema
    // pierde el campo `stock`, zod lo descartaría en silencio y este test falla.
    // La versión enviada es la actual del servidor (igualdad ya aplica).
    const versionServidor = await withAdmin((client) =>
      client.query<{ version: number }>(
        `select version from productos where id = $1`,
        [ids.producto]
      )
    );
    const versionActual = Number(versionServidor.rows[0].version);

    const upsertConStock = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({
        deviceId,
        operations: [
          {
            operationId: crypto.randomUUID(),
            tipo: 'producto_upsert',
            timestamp: Date.now(),
            payload: {
              id: ids.producto,
              categoriaId: ids.categoria,
              nombre: 'Café E2E',
              precio: 10,
              emoji: '☕',
              color: '#0EA5E9',
              orden: 0,
              activo: true,
              stock: 25,
              stockMinimo: 2,
              version: versionActual,
            },
          },
        ],
      });
    expect(upsertConStock.status).toBe(200);
    expect(upsertConStock.body.results[0].estado).toBe('aplicada');
    expect(upsertConStock.body.results[0].resultado.ignorado).toBeUndefined();

    const stockUpsert = await withAdmin((client) =>
      client.query<{ stock_actual: string }>(
        `select stock_actual from productos where id = $1`,
        [ids.producto]
      )
    );
    expect(Number(stockUpsert.rows[0].stock_actual)).toBe(25);
  });

  it('crea la cuenta con prueba gratis de 7 días y la pasa a modo consulta al vencer', async () => {
    const fingerprint = `fingerprint-registro-${sufijo}`;
    const registro = await request(app)
      .post('/api/registro')
      .send({
        nombre: `Empresa Registro ${sufijo}`,
        propietario: 'Propietario Registro',
        email: `registro-${sufijo}@test.local`,
        planCodigo: 'basico',
        fingerprint,
        nombreDispositivo: 'Caja Registro',
        plataforma: 'android',
        appVersion: '1.0.0',
      });

    expect(registro.status).toBe(201);
    empresaRegistroId = registro.body.empresa.id;
    const licenciaId = registro.body.licencia.id as string;
    expect(registro.body.empresa.nombre).toBe(`Empresa Registro ${sufijo}`);
    expect(registro.body.licencia.estado).toBe('activa');
    expect(registro.body.licencia.grace_dias).toBe(0);
    expect(registro.body.licencia.features).toEqual([...LICENSE_FEATURES]);
    expect(registro.body.estadoLicencia).toBe('activa');
    expect(registro.body.codigoActivacion).toBeUndefined();
    expect(registro.body.token).toBeTruthy();
    expect(registro.body.licenciaToken).toBeTruthy();
    expect(registro.body.features).toEqual([...LICENSE_FEATURES]);

    const venceMs = new Date(registro.body.licencia.vence_en).getTime();
    const diasVigencia = Math.round((venceMs - Date.now()) / 86_400_000);
    expect(diasVigencia).toBe(7);
    expect(registro.body.venceEn).toBe(new Date(venceMs).toISOString());

    const licenciaFirmada = decodeLicenseToken(registro.body.licenciaToken as string);
    expect(licenciaFirmada.licenseId).toBe(licenciaId);
    expect(licenciaFirmada.empresaId).toBe(empresaRegistroId);
    expect(licenciaFirmada.plan).toBe('basico');
    expect(licenciaFirmada.features).toEqual([...LICENSE_FEATURES]);
    expect(licenciaFirmada.graceUntil).toBe(licenciaFirmada.exp);
    expect(Math.abs(licenciaFirmada.exp * 1000 - venceMs)).toBeLessThanOrEqual(1_000);

    const privadaRegistro = crypto.createPrivateKey({
      key: Buffer.from(env.LICENSE_PRIVATE_KEY!, 'base64'),
      format: 'der',
      type: 'pkcs8',
    });
    const publicaRegistro = crypto
      .createPublicKey(privadaRegistro)
      .export({ format: 'der', type: 'spki' })
      .toString('base64');
    expect(verificarLicenciaConClave(registro.body.licenciaToken, publicaRegistro)).toBe(true);

    const deviceToken = registro.body.token as string;
    const deviceId = registro.body.dispositivo.id as string;

    const filaInicial = await withAdmin((client) =>
      client.query<{
        empresa_estado: string;
        licencia_estado: string;
        activada_en: Date | null;
        grace_dias: number;
        features: string[];
        licencia_firmada: string | null;
      }>(
        `select e.estado as empresa_estado, l.estado as licencia_estado,
                l.activada_en, l.grace_dias, l.features, d.licencia_firmada
         from empresas e
         join licencias l on l.empresa_id = e.id
         join dispositivos d on d.empresa_id = e.id
         where e.id = $1 and d.id = $2`,
        [empresaRegistroId, deviceId]
      )
    );
    expect(filaInicial.rows[0].empresa_estado).toBe('activa');
    expect(filaInicial.rows[0].licencia_estado).toBe('activa');
    expect(filaInicial.rows[0].activada_en).toBeTruthy();
    expect(filaInicial.rows[0].grace_dias).toBe(0);
    expect(filaInicial.rows[0].features).toEqual([...LICENSE_FEATURES]);
    expect(filaInicial.rows[0].licencia_firmada).toBe(registro.body.licenciaToken);

    const pullPrueba = await request(app)
      .get('/api/sync/pull')
      .query({ deviceId, limit: 500 })
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(pullPrueba.status).toBe(200);
    expect(pullPrueba.body.licencia.estado).toBe('activa');
    expect(pullPrueba.body.licencia.graceDias).toBe(0);
    expect(pullPrueba.body.licencia.token).toBe(registro.body.licenciaToken);

    const pushPrueba = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({
        deviceId,
        operations: [
          {
            operationId: crypto.randomUUID(),
            tipo: 'settings_upsert',
            timestamp: Date.now(),
            payload: { clave: 'moneda', valor: 'CUP', version: 1 },
          },
        ],
      });
    expect(pushPrueba.status).toBe(200);
    expect(pushPrueba.body.results[0].estado).toBe('aplicada');

    const adminToken = await entrarComoAdmin();
    const activasAntes = await request(app)
      .get('/api/admin/licencias')
      .query({ q: `Empresa Registro ${sufijo}`, estado: 'activa', limit: 200 })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(activasAntes.status).toBe(200);
    expect(
      activasAntes.body.licencias.some((fila: { id: string }) => fila.id === licenciaId)
    ).toBe(true);

    // Simula el vencimiento natural de la prueba: la licencia conserva estado
    // crudo `activa`, pero con vence_en pasado y grace_dias = 0 ya está vencida.
    await withAdmin((client) =>
      client.query(
        `update licencias set vence_en = now() - interval '1 second' where id = $1`,
        [licenciaId]
      )
    );

    const pushVencido = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({
        deviceId,
        operations: [
          {
            operationId: crypto.randomUUID(),
            tipo: 'settings_upsert',
            timestamp: Date.now(),
            payload: { clave: 'moneda', valor: 'USD', version: 2 },
          },
        ],
      });
    expect(pushVencido.status).toBe(403);
    expect(pushVencido.body.error).toBe('LICENCIA_VENCIDA');

    const pullVencido = await request(app)
      .get('/api/sync/pull')
      .query({ deviceId, limit: 500 })
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(pullVencido.status).toBe(403);
    expect(pullVencido.body.error).toBe('LICENCIA_VENCIDA');

    const consulta = await request(app)
      .get('/api/sync/pull-consulta')
      .query({ deviceId, limit: 500 })
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(consulta.status).toBe(200);
    expect(consulta.body.soloLectura).toBe(true);
    expect(consulta.body.licencia.estado).toBe('vencida');
    expect(consulta.body.licencia.token).toBeNull();

    const licenciaVencida = await request(app)
      .get('/api/device/licencia')
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(licenciaVencida.status).toBe(200);
    expect(licenciaVencida.body.estado).toBe('vencida');
    expect(licenciaVencida.body.token).toBeNull();

    const vencidas = await request(app)
      .get('/api/admin/licencias')
      .query({ q: `Empresa Registro ${sufijo}`, estado: 'vencida', limit: 200 })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(vencidas.status).toBe(200);
    expect(vencidas.body.licencias.some((fila: { id: string }) => fila.id === licenciaId)).toBe(
      true
    );
    expect(vencidas.body.conteos.vencidas).toBeGreaterThanOrEqual(1);

    const activasVencida = await request(app)
      .get('/api/admin/licencias')
      .query({ q: `Empresa Registro ${sufijo}`, estado: 'activa', limit: 200 })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(activasVencida.status).toBe(200);
    expect(activasVencida.body.total).toBe(0);

    const graciaVencida = await request(app)
      .get('/api/admin/licencias')
      .query({ q: `Empresa Registro ${sufijo}`, estado: 'gracia', limit: 200 })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(graciaVencida.status).toBe(200);
    expect(graciaVencida.body.total).toBe(0);

    // El login sigue permitido al vencer: el usuario entra para consultar y
    // renovar, pero sin licencia firmada no puede operar.
    const usuarioRegistro = `reg${sufijo}`;
    const crearUsuario = await request(app)
      .post('/api/admin/usuarios')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        empresaId: empresaRegistroId,
        nombre: 'Usuario Registro',
        usuario: usuarioRegistro,
        rol: 'dependiente',
      });
    expect(crearUsuario.status).toBe(201);
    const loginVencido = await request(app).post('/api/auth/usuario').send({
      usuario: usuarioRegistro,
      pin: '1234',
      fingerprint: `fingerprint-registro-login-${sufijo}`,
      nombre: 'Caja Login Vencida',
      plataforma: 'android',
      appVersion: '1.0.0',
    });
    expect(loginVencido.status).toBe(200);
    expect(loginVencido.body.estadoLicencia).toBe('vencida');
    expect(loginVencido.body.licencia).toBeNull();
    expect(loginVencido.body.token).toBeTruthy();

    // Renovar con código sobre una prueba vencida debe mantenerla vencida (y
    // sin token) hasta que el cliente canjee el código.
    const renovar = await request(app)
      .post(`/api/admin/licencias/${licenciaId}/renovar`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        venceEn: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        graceDias: 0,
      });
    expect(renovar.status).toBe(201);
    expect(renovar.body.codigo).toMatch(/^MICAJA-/);

    const trasRenovar = await withAdmin((client) =>
      client.query<{ estado: string; vence_en: Date; licencia_firmada: string | null }>(
        `select l.estado, l.vence_en, d.licencia_firmada
         from licencias l
         join dispositivos d on d.empresa_id = l.empresa_id
         where l.id = $1 and d.id = $2`,
        [licenciaId, deviceId]
      )
    );
    expect(trasRenovar.rows[0].estado).toBe('vencida');
    expect(trasRenovar.rows[0].vence_en.getTime()).toBeGreaterThan(Date.now());
    expect(trasRenovar.rows[0].licencia_firmada).toBeNull();

    const licenciaAunVencida = await request(app)
      .get('/api/device/licencia')
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(licenciaAunVencida.body.estado).toBe('vencida');
    expect(licenciaAunVencida.body.token).toBeNull();

    const consultaTrasRenovar = await request(app)
      .get('/api/sync/pull-consulta')
      .query({ deviceId, limit: 500 })
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(consultaTrasRenovar.status).toBe(200);
    expect(consultaTrasRenovar.body.licencia.estado).toBe('vencida');
    expect(consultaTrasRenovar.body.licencia.token).toBeNull();

    const canje = await request(app).post('/api/activar').send({
      codigo: renovar.body.codigo,
      fingerprint,
      nombre: 'Caja Registro',
      plataforma: 'android',
      appVersion: '1.0.0',
    });
    expect(canje.status).toBe(201);
    expect(canje.body.via).toBe('codigo');
    expect(canje.body.licencia).toBeTruthy();

    const pullRenovado = await request(app)
      .get('/api/sync/pull')
      .query({ deviceId, limit: 500 })
      .set('Authorization', `Bearer ${canje.body.token}`);
    expect(pullRenovado.status).toBe(200);
    expect(pullRenovado.body.licencia.estado).toBe('activa');
    expect(pullRenovado.body.licencia.token).toBe(canje.body.licencia);
    const payloadRenovado = decodeLicenseToken(canje.body.licencia);
    expect(payloadRenovado.features).toEqual([...LICENSE_FEATURES]);
    expect(payloadRenovado.graceUntil).toBe(payloadRenovado.exp);

    // También debe recuperarse tras una activación directa desde el panel.
    await withAdmin((client) =>
      client.query(
        `update licencias set vence_en = now() - interval '1 second' where id = $1`,
        [licenciaId]
      )
    );
    const activarDirecto = await request(app)
      .post(`/api/admin/licencias/${licenciaId}/activar`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        venceEn: new Date(Date.now() + 60 * 86_400_000).toISOString(),
        graceDias: 0,
      });
    expect(activarDirecto.status).toBe(200);
    expect(activarDirecto.body.licencia.estado).toBe('activa');

    const pullDirecto = await request(app)
      .get('/api/sync/pull')
      .query({ deviceId, limit: 500 })
      .set('Authorization', `Bearer ${canje.body.token}`);
    expect(pullDirecto.status).toBe(200);
    expect(pullDirecto.body.licencia.estado).toBe('activa');
    expect(pullDirecto.body.licencia.token).toBeTruthy();
    expect(pullDirecto.body.licencia.token).not.toBe(canje.body.licencia);
  });

  it('crea el administrador en el registro y rechaza usuarios duplicados entre negocios', async () => {
    const usuario = `reg-${sufijo}`;
    const pin = '4321';
    const pinHash = hashPin(pin);
    const base = {
      propietario: 'Propietario Registro Duplicado',
      planCodigo: 'basico',
      plataforma: 'android',
      appVersion: '1.0.0',
      usuario,
      pinHash,
    };

    const primero = await request(app)
      .post('/api/registro')
      .send({
        ...base,
        nombre: `Empresa Registro A ${sufijo}`,
        fingerprint: `registro-dup-a-${sufijo}`,
        nombreDispositivo: 'Caja Registro A',
      });
    expect(primero.status).toBe(201);
    expect(primero.body.usuario).toMatchObject({
      usuario,
      rol: 'propietario',
      activo: true,
      version: 1,
    });
    const empresaPrimeraId = primero.body.empresa.id as string;

    try {
      const login = await request(app).post('/api/auth/usuario').send({
        usuario,
        pin,
        fingerprint: `registro-dup-login-${sufijo}`,
        nombre: 'Caja Login',
        plataforma: 'android',
        appVersion: '1.0.0',
      });
      expect(login.status).toBe(200);
      expect(login.body.usuario.id).toBe(primero.body.usuario.id);
      expect(login.body.empresa.id).toBe(empresaPrimeraId);

      const segundo = await request(app)
        .post('/api/registro')
        .send({
          ...base,
          usuario: usuario.toUpperCase(),
          nombre: `Empresa Registro B ${sufijo}`,
          fingerprint: `registro-dup-b-${sufijo}`,
          nombreDispositivo: 'Caja Registro B',
        });
      expect(segundo.status).toBe(409);
      expect(segundo.body.error).toBe('USUARIO_DUPLICADO');

      const restantes = await withAdmin((client) =>
        client.query<{ n: string }>(
          `select count(*)::text as n from empresas where nombre = $1`,
          [`Empresa Registro B ${sufijo}`]
        )
      );
      expect(restantes.rows[0].n).toBe('0');
    } finally {
      await withAdmin((client) =>
        client.query(`delete from empresas where id = $1`, [empresaPrimeraId])
      );
    }
  });

  it('valida disponibilidad y rechaza duplicados al crear o editar desde el panel', async () => {
    const sinToken = await request(app)
      .get('/api/admin/usuarios/disponible')
      .query({ usuario: `libre-${sufijo}` });
    expect(sinToken.status).toBe(401);

    const adminToken = await entrarComoAdmin();
    const usuarioA = `adma-${sufijo}`;
    const usuarioB = `admb-${sufijo}`;
    const usuarioLibre = `libre-${sufijo}`;

    const crearA = await request(app)
      .post('/api/admin/usuarios')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ empresaId, nombre: 'Usuario Panel A', usuario: usuarioA, rol: 'dependiente' });
    expect(crearA.status).toBe(201);
    const idA = crearA.body.usuario.id as string;

    const crearB = await request(app)
      .post('/api/admin/usuarios')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ empresaId, nombre: 'Usuario Panel B', usuario: usuarioB, rol: 'dependiente' });
    expect(crearB.status).toBe(201);
    const idB = crearB.body.usuario.id as string;

    const duplicadoAlta = await request(app)
      .post('/api/admin/usuarios')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        empresaId,
        nombre: 'Usuario Duplicado',
        usuario: usuarioA.toUpperCase(),
        rol: 'dependiente',
      });
    expect(duplicadoAlta.status).toBe(409);
    expect(duplicadoAlta.body.error).toBe('USUARIO_DUPLICADO');

    const duplicadoEdicion = await request(app)
      .patch(`/api/admin/usuarios/${idB}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ usuario: usuarioA.toUpperCase() });
    expect(duplicadoEdicion.status).toBe(409);
    expect(duplicadoEdicion.body.error).toBe('USUARIO_DUPLICADO');

    const propia = await request(app)
      .get('/api/admin/usuarios/disponible')
      .query({ usuario: usuarioA.toUpperCase(), exceptoId: idA })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(propia.status).toBe(200);
    expect(propia.body).toEqual({ usuario: usuarioA, disponible: true });

    const ajena = await request(app)
      .get('/api/admin/usuarios/disponible')
      .query({ usuario: usuarioA, exceptoId: idB })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ajena.status).toBe(200);
    expect(ajena.body).toEqual({ usuario: usuarioA, disponible: false });

    const libre = await request(app)
      .get('/api/admin/usuarios/disponible')
      .query({ usuario: usuarioLibre })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(libre.status).toBe(200);
    expect(libre.body).toEqual({ usuario: usuarioLibre, disponible: true });
  });

  async function entrarComoAdmin(): Promise<string> {
    const login = await request(app)
      .post('/api/admin/auth/login')
      .send({ email, password });
    expect(login.status).toBe(200);
    return login.body.token as string;
  }

  async function licenciaDeEmpresa(adminToken: string, empresaBuscada: string): Promise<string> {
    const listado = await request(app)
      .get('/api/admin/licencias')
      .query({ limit: 200 })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listado.status).toBe(200);
    const licencia = listado.body.licencias.find(
      (fila: { empresa_id: string }) => fila.empresa_id === empresaBuscada
    );
    expect(licencia).toBeDefined();
    return licencia.id as string;
  }

  it('la licencia permite varias instalaciones y el código es reutilizable', async () => {
    const adminToken = await entrarComoAdmin();
    const licenciaId = await licenciaDeEmpresa(adminToken, empresaId);

    const generado = await request(app)
      .post(`/api/admin/licencias/${licenciaId}/codigo`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(generado.status).toBe(201);
    const codigo = generado.body.codigo as string;

    async function activar(fingerprint: string) {
      return request(app).post('/api/activar').send({
        codigo,
        fingerprint,
        nombre: `Caja ${fingerprint}`,
        plataforma: 'android',
        appVersion: '1.0.0',
      });
    }

    // El mismo código sirve para todas las instalaciones mientras esté vigente.
    const respuestas: Array<{ body: { token: string } }> = [];
    for (let n = 2; n <= 6; n += 1) {
      const respuesta = await activar(`fingerprint-d${n}-${sufijo}`);
      expect(respuesta.status).toBe(201);
      respuestas.push(respuesta);
    }

    const tokens = await Promise.all(
      respuestas.map(async (respuesta) => {
        const licencia = await request(app)
          .get('/api/device/licencia')
          .set('Authorization', `Bearer ${respuesta.body.token}`);
        expect(licencia.status).toBe(200);
        return licencia.body.token as string;
      })
    );
    expect(new Set(tokens).size).toBe(1);

    const lista = await request(app)
      .get('/api/device/dispositivos')
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(lista.status).toBe(200);
    const activos = lista.body.dispositivos.filter(
      (d: { estado: string }) => d.estado === 'activo'
    );
    expect(activos.length).toBeGreaterThanOrEqual(6);
    expect(new Set(activos.map((d: { emitidaEn: string | null }) => d.emitidaEn)).size).toBe(1);

    // Desvincular sigue siendo una operación administrativa del negocio.
    const tercero = activos.find((d: { esEste: boolean }) => !d.esEste);
    const sinCodigo = await request(app)
      .post('/api/device/desvincular')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({ dispositivoId: tercero.id });
    expect(sinCodigo.status).toBe(403);
    expect(sinCodigo.body.error).toBe('CODIGO_REQUERIDO');

    const conCodigo = await request(app)
      .post('/api/device/desvincular')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({ dispositivoId: tercero.id, codigo });
    expect(conCodigo.status).toBe(200);
    expect(conCodigo.body.dispositivo.id).toBe(tercero.id);

    const conCodigoInvalido = await request(app)
      .post('/api/device/desvincular')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({ dispositivoId: tercero.id, codigo: 'MICAJA-AAAA-AAAA-AAAA' });
    expect(conCodigoInvalido.status).toBe(403);
    expect(conCodigoInvalido.body.error).toBe('CODIGO_INVALIDO');
  });

  it('invita un trabajador y activa su dispositivo con rol limitado', async () => {
    const invitacion = await request(app)
      .post('/api/device/invitaciones')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({ rol: 'dependiente', expiraHoras: 24 });
    expect(invitacion.status).toBe(201);
    expect(invitacion.body.codigo).toMatch(/^MICAJA-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const activar = await request(app).post('/api/activar').send({
      codigo: invitacion.body.codigo,
      fingerprint: `fingerprint-inv-${sufijo}`,
      nombre: 'Caja Trabajador',
      plataforma: 'android',
      appVersion: '1.0.0',
    });
    expect(activar.status).toBe(201);
    expect(activar.body.via).toBe('invitacion');
    expect(activar.body.rol).toBe('dependiente');

    // La invitación es de un solo uso.
    const reuso = await request(app).post('/api/activar').send({
      codigo: invitacion.body.codigo,
      fingerprint: `fingerprint-inv2-${sufijo}`,
      nombre: 'Caja Trabajador 2',
      plataforma: 'android',
      appVersion: '1.0.0',
    });
    expect(reuso.status).toBe(409);
    expect(reuso.body.error).toBe('INVITACION_USADA');

    // El dispositivo del trabajador queda sincronizando con su empresa.
    const pullTrabajador = await request(app)
      .get('/api/sync/pull')
      .query({ deviceId: activar.body.dispositivo.id, since: new Date(0).toISOString() })
      .set('Authorization', `Bearer ${activar.body.token}`);
    expect(pullTrabajador.status).toBe(200);
    expect(pullTrabajador.body.licencia.estado).toBe('activa');
  });

  it('permite activar la misma instalación en otro negocio', async () => {
    const adminToken = await entrarComoAdmin();

    const creada = await request(app)
      .post('/api/admin/empresas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nombre: `Empresa Cruzada ${sufijo}`,
        propietario: 'Otro Dueno',
        planCodigo: 'basico',
      });
    expect(creada.status).toBe(201);
    empresaCruzadaId = creada.body.empresa.id;

    // `fingerprint-<sufijo>` ya está registrada en la empresa principal, pero
    // la huella ya no ata la instalación a un negocio.
    const intento = await request(app).post('/api/activar').send({
      codigo: creada.body.codigoActivacion,
      fingerprint: `fingerprint-${sufijo}`,
      nombre: 'Caja Cruzada',
      plataforma: 'android',
      appVersion: '1.0.0',
    });
    expect(intento.status).toBe(201);
    expect(intento.body.empresa.id).toBe(empresaCruzadaId);

    const cruzada = await withAdmin((client) =>
      client.query<{ total: number }>(
        `select count(*)::int as total from dispositivos where empresa_id = $1`,
        [empresaCruzadaId]
      )
    );
    expect(cruzada.rows[0].total).toBe(1);
  });

  it('suspende la licencia y el servidor corta la sincronización', async () => {
    const adminToken = await entrarComoAdmin();
    const licenciaId = await licenciaDeEmpresa(adminToken, empresaId);

    const suspender = await request(app)
      .patch(`/api/admin/licencias/${licenciaId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ estado: 'suspendida' });
    expect(suspender.status).toBe(200);

    const pushSuspendido = await request(app)
      .post('/api/sync/push')
      .set('Authorization', `Bearer ${deviceToken}`)
      .send({
        deviceId,
        operations: [
          {
            operationId: crypto.randomUUID(),
            tipo: 'settings_upsert',
            timestamp: Date.now(),
            payload: { clave: 'moneda', valor: 'CUP', version: 2 },
          },
        ],
      });
    expect(pushSuspendido.status).toBe(403);
    expect(pushSuspendido.body.error).toBe('LICENCIA_SUSPENDIDA');

    const licenciaSuspendida = await request(app)
      .get('/api/device/licencia')
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(licenciaSuspendida.status).toBe(200);
    expect(licenciaSuspendida.body.estado).toBe('suspendida');
    expect(licenciaSuspendida.body.token).toBeNull();

    const reactivar = await request(app)
      .patch(`/api/admin/licencias/${licenciaId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ estado: 'activa' });
    expect(reactivar.status).toBe(200);

    const licenciaReactivada = await request(app)
      .get('/api/device/licencia')
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(licenciaReactivada.status).toBe(200);
    expect(licenciaReactivada.body.estado).toBe('activa');
    // La reactivación re-firma y vuelve a entregar el token.
    expect(licenciaReactivada.body.token).not.toBeNull();

    const pullRecuperado = await request(app)
      .get('/api/sync/pull')
      .query({ deviceId, since: new Date(0).toISOString() })
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(pullRecuperado.status).toBe(200);
    expect(pullRecuperado.body.licencia.token).toBe(licenciaReactivada.body.token);
  });

  it('genera un código de renovación sin activar la licencia hasta que se canjea', async () => {
    const adminToken = await entrarComoAdmin();
    const licenciaId = await licenciaDeEmpresa(adminToken, empresaId);

    const vencer = await request(app)
      .patch(`/api/admin/licencias/${licenciaId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ estado: 'vencida' });
    expect(vencer.status).toBe(200);

    const renovar = await request(app)
      .post(`/api/admin/licencias/${licenciaId}/renovar`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ venceEn: new Date(Date.now() + 30 * 86_400_000).toISOString() });
    expect(renovar.status).toBe(201);
    expect(renovar.body.codigo).toMatch(/^MICAJA-/);

    const dispositivo = await request(app)
      .get('/api/device/licencia')
      .set('Authorization', `Bearer ${deviceToken}`);
    expect(dispositivo.body.estado).toBe('vencida');
    expect(dispositivo.body.token).toBeNull();
  });

  it('lista planes, resume la plataforma y activa una licencia directamente', async () => {
    const adminToken = await entrarComoAdmin();

    const planes = await request(app)
      .get('/api/admin/planes')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(planes.status).toBe(200);
    expect(planes.body.planes.some((plan: { codigo: string }) => plan.codigo === 'basico')).toBe(
      true
    );

    const creada = await request(app)
      .post('/api/admin/empresas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nombre: `Empresa Panel ${sufijo}`,
        propietario: 'Propietario Panel',
        planCodigo: 'basico',
      });
    expect(creada.status).toBe(201);
    empresaPanelId = creada.body.empresa.id;
    const licenciaId = creada.body.licencia.id as string;

    const inicial = await request(app)
      .get(`/api/admin/licencias/${licenciaId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(inicial.status).toBe(200);
    expect(inicial.body.licencia.estado).toBe('pendiente');
    expect(inicial.body.licencia.empresa_estado).toBe('pendiente');

    const venceEn = new Date(Date.now() + 180 * 86_400_000).toISOString();
    const activada = await request(app)
      .post(`/api/admin/licencias/${licenciaId}/activar`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ venceEn, graceDias: 10 });
    expect(activada.status).toBe(200);
    expect(activada.body.licencia.estado).toBe('activa');
    expect(new Date(activada.body.licencia.vence_en).toISOString()).toBe(venceEn);
    expect(activada.body.licencia.grace_dias).toBe(10);
    expect(activada.body.licencia.activada_en).toBeTruthy();

    const empresa = await request(app)
      .get(`/api/admin/empresas/${empresaPanelId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(empresa.status).toBe(200);
    expect(empresa.body.empresa.estado).toBe('activa');
    expect(empresa.body.empresa.licencia_estado).toBe('activa');

    const eventos = await request(app)
      .get(`/api/admin/licencias/${licenciaId}/eventos`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(eventos.status).toBe(200);
    expect(
      eventos.body.eventos.some(
        (evento: { tipo: string; payload: { via?: string } }) =>
          evento.tipo === 'activada' && evento.payload.via === 'panel'
      )
    ).toBe(true);

    const resumen = await request(app)
      .get('/api/admin/resumen')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(resumen.status).toBe(200);
    expect(resumen.body.conteos.empresas_total).toBeGreaterThanOrEqual(1);
    expect(resumen.body.conteos.licencias_activas).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(resumen.body.atencion)).toBe(true);
    expect(Array.isArray(resumen.body.eventos)).toBe(true);

    // El código sigue disponible tras la activación directa para registrar
    // terminales sin volver a tocar la vigencia.
    const codigo = await request(app)
      .post(`/api/admin/licencias/${licenciaId}/codigo`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(codigo.status).toBe(201);
    const activarDispositivo = await request(app).post('/api/activar').send({
      codigo: codigo.body.codigo,
      fingerprint: `fingerprint-panel-${sufijo}`,
      nombre: 'Caja Panel',
      plataforma: 'android',
      appVersion: '1.0.0',
    });
    expect(activarDispositivo.status).toBe(201);
    expect(activarDispositivo.body.empresa.id).toBe(empresaPanelId);

    const invalido = await request(app)
      .post(`/api/admin/licencias/${licenciaId}/activar`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ venceEn: new Date(Date.now() - 86_400_000).toISOString() });
    expect(invalido.status).toBe(400);
    expect(invalido.body.error).toBe('VENCIMIENTO_INVALIDO');
  });

  it('admin crea usuarios con PIN inicial, ajusta stock y consulta la auditoría', async () => {
    const adminToken = await entrarComoAdmin();
    const autorizacion = { Authorization: `Bearer ${adminToken}` };
    const usuarioTecnico = `panel${sufijo}`;

    const creado = await request(app)
      .post('/api/admin/usuarios')
      .set(autorizacion)
      .send({
        empresaId,
        nombre: 'Usuario del panel',
        usuario: usuarioTecnico,
        rol: 'dependiente',
      });
    expect(creado.status).toBe(201);
    expect(creado.body.pinInicial).toBe('1234');
    const usuarioId = creado.body.usuario.id as string;

    const login = await request(app).post('/api/auth/usuario').send({
      usuario: usuarioTecnico,
      pin: '1234',
      fingerprint: `fingerprint-panel-${sufijo}`,
      nombre: 'Caja panel',
      plataforma: 'android',
    });
    expect(login.status).toBe(200);

    const reset = await request(app)
      .post(`/api/admin/usuarios/${usuarioId}/reset-pin`)
      .set(autorizacion);
    expect(reset.status).toBe(200);
    expect(reset.body.pinInicial).toBe('1234');

    const categoria = await request(app)
      .post('/api/admin/catalogo/categorias')
      .set(autorizacion)
      .send({ empresaId, nombre: `Categoría panel ${sufijo}` });
    expect(categoria.status).toBe(201);

    const producto = await request(app)
      .post('/api/admin/catalogo/productos')
      .set(autorizacion)
      .send({
        empresaId,
        categoriaId: categoria.body.categoria.id,
        nombre: `Producto panel ${sufijo}`,
        precio: 5,
      });
    expect(producto.status).toBe(201);
    const productoId = producto.body.producto.id as string;

    const ajuste = await request(app)
      .post(`/api/admin/catalogo/productos/${productoId}/ajustar-stock`)
      .set(autorizacion)
      .send({ cantidad: 10, motivo: 'Carga inicial desde el panel' });
    expect(ajuste.status).toBe(200);
    expect(Number(ajuste.body.stockActual)).toBe(10);

    const listadoProductos = await request(app)
      .get('/api/admin/catalogo/productos')
      .query({ empresaId, q: `Producto panel ${sufijo}` })
      .set(autorizacion);
    expect(listadoProductos.status).toBe(200);
    expect(listadoProductos.body.total).toBe(1);
    expect(listadoProductos.body.items[0].id).toBe(productoId);

    const listadoVentas = await request(app)
      .get('/api/admin/operacion/ventas')
      .query({ empresaId })
      .set(autorizacion);
    expect(listadoVentas.status).toBe(200);
    expect(listadoVentas.body.items.length).toBeGreaterThan(0);
    expect(listadoVentas.body.items[0].items.length).toBeGreaterThan(0);

    const ventaId = listadoVentas.body.items[0].id as string;
    const anulacion = await request(app)
      .post(`/api/admin/operacion/ventas/${ventaId}/anular`)
      .set(autorizacion)
      .send({ motivo: 'Revisión desde el panel' });
    expect(anulacion.status).toBe(200);
    expect(anulacion.body.anulada).toBe(true);

    const dispositivos = await request(app)
      .get('/api/admin/plataforma/dispositivos')
      .query({ empresaId })
      .set(autorizacion);
    expect(dispositivos.status).toBe(200);
    expect(dispositivos.body.total).toBeGreaterThan(0);

    const auditoria = await request(app)
      .get('/api/admin/plataforma/auditoria')
      .query({ empresaId, accion: 'usuario.creado' })
      .set(autorizacion);
    expect(auditoria.status).toBe(200);
    expect(auditoria.body.total).toBeGreaterThan(0);

    const borrado = await request(app)
      .delete(`/api/admin/catalogo/productos/${productoId}`)
      .set(autorizacion);
    expect(borrado.status).toBe(204);

    const trasBorrar = await request(app)
      .get('/api/admin/catalogo/productos')
      .query({ empresaId, q: `Producto panel ${sufijo}` })
      .set(autorizacion);
    expect(trasBorrar.body.total).toBe(0);
  });

  it('lista turnos de caja desde el panel sin errores de enum', async () => {
    const adminToken = await entrarComoAdmin();
    const respuesta = await request(app)
      .get('/api/admin/operacion/turnos')
      .set('Authorization', `Bearer ${adminToken}`)
      .query({ empresaId, limit: 25 });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.total).toBeGreaterThan(0);
    expect(respuesta.body.items[0].empresa_nombre).toBe(`Empresa E2E ${sufijo}`);
  });

  it('gestiona el borrado de administradores y protege al propietario', async () => {
    const adminToken = await entrarComoAdmin();
    const autorizacion = { Authorization: `Bearer ${adminToken}` };
    const correo = `borrar-${sufijo}@test.local`;

    const creado = await request(app)
      .post('/api/admin/plataforma/administradores')
      .set(autorizacion)
      .send({ email: correo, nombre: 'Admin temporal', password: 'ClaveSegura123' });
    expect(creado.status).toBe(201);
    const id = creado.body.administrador.id as string;

    const incorrecto = await request(app)
      .delete(`/api/admin/plataforma/administradores/${id}`)
      .set(autorizacion)
      .send({ email: `otro-${sufijo}@test.local` });
    expect(incorrecto.status).toBe(409);
    expect(incorrecto.body.error).toBe('CONFIRMACION_INVALIDA');

    const propio = await request(app)
      .delete(`/api/admin/plataforma/administradores/${adminId}`)
      .set(autorizacion)
      .send({ email: correo });
    expect(propio.status).toBe(409);
    expect(propio.body.error).toBe('ADMIN_PROTEGIDO');

    await withAdmin((client) =>
      client.query(`update admin_usuarios set protegido = true where id = $1`, [id])
    );
    const protegido = await request(app)
      .delete(`/api/admin/plataforma/administradores/${id}`)
      .set(autorizacion)
      .send({ email: correo });
    expect(protegido.status).toBe(409);
    expect(protegido.body.error).toBe('ADMIN_PROTEGIDO');

    await withAdmin((client) =>
      client.query(`update admin_usuarios set protegido = false where id = $1`, [id])
    );
    const borrado = await request(app)
      .delete(`/api/admin/plataforma/administradores/${id}`)
      .set(autorizacion)
      .send({ email: correo });
    expect(borrado.status).toBe(204);

    const listado = await request(app)
      .get('/api/admin/plataforma/administradores')
      .set(autorizacion)
      .query({ q: correo });
    expect(listado.status).toBe(200);
    expect(listado.body.total).toBe(0);
  });

  it('elimina definitivamente una empresa y todos sus datos', async () => {
    const adminToken = await entrarComoAdmin();
    const autorizacion = { Authorization: `Bearer ${adminToken}` };
    const nombre = `Empresa E2E ${sufijo}`;

    const rechazo = await request(app)
      .delete(`/api/admin/empresas/${empresaId}/permanente`)
      .set(autorizacion)
      .send({ nombre: 'Nombre equivocado' });
    expect(rechazo.status).toBe(409);
    expect(rechazo.body.error).toBe('CONFIRMACION_INVALIDA');

    const borrado = await request(app)
      .delete(`/api/admin/empresas/${empresaId}/permanente`)
      .set(autorizacion)
      .send({ nombre });
    expect(borrado.status).toBe(204);

    const restos = await withAdmin(async (client) => {
      const tablas = [
        'venta_items',
        'ventas',
        'movimientos_inventario',
        'conteos_inventario',
        'movimientos_caja',
        'gastos',
        'sync_operations',
        'turnos_caja',
        'invitaciones',
        'productos',
        'categorias',
        'usuarios',
        'dispositivos',
        'licencias_eventos',
        'licencias',
        'settings',
        'contadores',
        'auditoria',
      ];
      const conteos: Record<string, number> = {};
      for (const tabla of tablas) {
        const fila = await client.query<{ total: number }>(
          `select count(*)::int as total from ${tabla} where empresa_id = $1`,
          [empresaId]
        );
        conteos[tabla] = fila.rows[0].total;
      }
      const empresa = await client.query<{ total: number }>(
        `select count(*)::int as total from empresas where id = $1`,
        [empresaId]
      );
      const auditoria = await client.query<{ total: number }>(
        `select count(*)::int as total from auditoria
         where accion = 'empresa.eliminada_definitivamente' and entidad_id = $1`,
        [empresaId]
      );
      return {
        conteos,
        empresa: empresa.rows[0].total,
        auditoria: auditoria.rows[0].total,
      };
    });

    expect(restos.empresa).toBe(0);
    for (const [tabla, total] of Object.entries(restos.conteos)) {
      expect(total, tabla).toBe(0);
    }
    expect(restos.auditoria).toBe(1);
  });
});

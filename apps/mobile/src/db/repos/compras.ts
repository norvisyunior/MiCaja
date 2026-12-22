import type { SQLiteDatabase } from 'expo-sqlite';
import type { Compra, CompraItem, FormaPagoCompra } from '../../types';
import { pedirSyncAhora } from '../../sync/disparador';
import { desglosePagoCompra } from '../../utils/compra';
import { ahoraIso, nuevoUuid, obtenerContextoLocal } from '../contexto';
import {
  encolarCompra,
  encolarCompraAnulacion,
  encolarMovimientoCajaUpsert,
} from '../sync/encolar';
import { calcularDigitalLocal, calcularEfectivoLocal } from './capital';
import { registrarMovimientoLocal } from './inventario';

/** Límites alineados con la validación compartida y las columnas del servidor. */
const MAX_MONTO = 100_000_000_000;
const MAX_CANTIDAD = 1_000_000;
const MAX_ITEMS = 200;
const MAX_MOTIVO = 200;
const EPSILON = 0.0001;

const redondear = (valor: number): number => Math.round(valor * 100) / 100;

export interface CompraItemNuevo {
  productoId: number;
  cantidad: number;
  costoUnitario: number;
}

export interface CompraNueva {
  usuarioId: number;
  fecha: string;
  formaPago: FormaPagoCompra;
  items: CompraItemNuevo[];
  montoEfectivo?: number;
  montoDigital?: number;
  /** Id local del proveedor elegido; `null` o ausente registra "Otro". */
  proveedorId?: number | null;
}

interface FilaCompra {
  id: number;
  uuid: string;
  usuario_id: number | null;
  fecha: string;
  forma_pago: string;
  total: number;
  monto_efectivo?: number;
  monto_digital?: number;
  proveedor_id: number | null;
  proveedor_nombre: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  usuario_nombre: string | null;
}

interface FilaCompraItem {
  id: number;
  uuid: string;
  compra_id: number;
  producto_id: number | null;
  nombre: string;
  cantidad: number;
  costo_unitario: number;
  costo_anterior: number | null;
  subtotal: number;
}

interface FilaProductoCompra {
  id: number;
  uuid: string | null;
  nombre: string;
  stock: number;
  costo_unitario: number | null;
}

const CAMPOS_COMPRA = `c.id, c.uuid, c.usuario_id, c.fecha, c.forma_pago, c.total,
                      c.monto_efectivo, c.monto_digital,
                      c.proveedor_id, c.proveedor_nombre,
                      c.version, c.created_at, c.updated_at, c.deleted_at,
                      u.nombre AS usuario_nombre`;
const CAMPOS_ITEM = `id, uuid, compra_id, producto_id, nombre, cantidad,
                    costo_unitario, costo_anterior, subtotal`;

const A_ITEM = (f: FilaCompraItem): CompraItem => ({
  id: f.id,
  uuid: f.uuid,
  compraId: f.compra_id,
  productoId: f.producto_id,
  nombre: f.nombre,
  cantidad: f.cantidad,
  costoUnitario: f.costo_unitario,
  costoAnterior: f.costo_anterior,
  subtotal: f.subtotal,
});

const A_COMPRA = (f: FilaCompra, items: CompraItem[]): Compra => ({
  id: f.id,
  uuid: f.uuid,
  usuarioId: f.usuario_id,
  fecha: f.fecha,
  formaPago: f.forma_pago as FormaPagoCompra,
  total: f.total,
  montoEfectivo:
    f.monto_efectivo ?? (f.forma_pago === 'efectivo' ? f.total : 0),
  montoDigital:
    f.monto_digital ?? (f.forma_pago === 'digital' ? f.total : 0),
  proveedorId: f.proveedor_id ?? null,
  proveedorNombre: f.proveedor_nombre ?? null,
  version: f.version,
  deletedAt: f.deleted_at,
  createdAt: f.created_at,
  items,
  usuarioNombre: f.usuario_nombre ?? undefined,
});

async function exigirAdmin(
  db: SQLiteDatabase,
  empresaId: string,
  usuarioId: number
): Promise<void> {
  if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
    throw new Error('NO_AUTORIZADO');
  }
  const usuario = await db.getFirstAsync<{ rol: string; activo: number }>(
    `SELECT rol, activo FROM usuarios
     WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
    empresaId,
    usuarioId
  );
  if (!usuario || usuario.rol !== 'admin' || usuario.activo !== 1) {
    throw new Error('NO_AUTORIZADO');
  }
}

async function turnoAbiertoId(
  db: SQLiteDatabase,
  empresaId: string
): Promise<number | null> {
  const fila = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM turnos_caja
     WHERE empresa_id = ? AND estado = 'abierto'
     ORDER BY id DESC LIMIT 1`,
    empresaId
  );
  return fila?.id ?? null;
}

function normalizarFecha(fecha: string): string {
  const d = new Date(fecha);
  if (!Number.isFinite(d.getTime())) throw new Error('FECHA_INVALIDA');
  return d.toISOString();
}

/**
 * Registra una compra de mercancía: suma stock, actualiza el último costo de
 * compra y descuenta el efectivo o el saldo digital del negocio.
 */
export async function crearCompra(
  db: SQLiteDatabase,
  compra: CompraNueva
): Promise<Compra> {
  let creada: Compra | null = null;

  await db.withTransactionAsync(async () => {
    const contexto = await obtenerContextoLocal(db);
    const empresaId = contexto.empresaId;
    await exigirAdmin(db, empresaId, compra.usuarioId);

    if (
      compra.formaPago !== 'efectivo' &&
      compra.formaPago !== 'digital' &&
      compra.formaPago !== 'mixto'
    ) {
      throw new Error('FORMA_PAGO_INVALIDA');
    }
    const fecha = normalizarFecha(compra.fecha);

    if (!Array.isArray(compra.items) || compra.items.length === 0) {
      throw new Error('SIN_ITEMS');
    }
    if (compra.items.length > MAX_ITEMS) {
      throw new Error('DEMASIADOS_ITEMS');
    }

    const vistos = new Set<number>();
    const lineas: {
      producto: FilaProductoCompra;
      productoUuid: string;
      cantidad: number;
      costoUnitario: number;
      costoAnterior: number | null;
      subtotal: number;
    }[] = [];

    for (const item of compra.items) {
      if (!Number.isInteger(item.productoId) || item.productoId <= 0) {
        throw new Error('PRODUCTO_INVALIDO');
      }
      if (vistos.has(item.productoId)) throw new Error('PRODUCTO_DUPLICADO');
      vistos.add(item.productoId);

      if (
        !Number.isInteger(item.cantidad) ||
        item.cantidad <= 0 ||
        item.cantidad > MAX_CANTIDAD
      ) {
        throw new Error('CANTIDAD_INVALIDA');
      }
      if (
        !Number.isFinite(item.costoUnitario) ||
        item.costoUnitario <= 0 ||
        item.costoUnitario > MAX_MONTO
      ) {
        throw new Error('COSTO_INVALIDO');
      }
      const costoUnitario = redondear(item.costoUnitario);
      if (!(costoUnitario > 0) || costoUnitario > MAX_MONTO) {
        throw new Error('COSTO_INVALIDO');
      }

      const subtotal = redondear(item.cantidad * costoUnitario);
      if (!Number.isFinite(subtotal) || subtotal <= 0 || subtotal > MAX_MONTO) {
        throw new Error('SUBTOTAL_INVALIDO');
      }

      const producto = await db.getFirstAsync<FilaProductoCompra>(
        `SELECT id, uuid, nombre, stock, costo_unitario
         FROM productos
         WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
        empresaId,
        item.productoId
      );
      if (!producto) throw new Error('PRODUCTO_INVALIDO');
      if (!producto.uuid) throw new Error('IDENTIDAD_INCOMPLETA');

      lineas.push({
        producto,
        productoUuid: producto.uuid,
        cantidad: item.cantidad,
        costoUnitario,
        costoAnterior: producto.costo_unitario ?? null,
        subtotal,
      });
    }

    const total = redondear(lineas.reduce((suma, l) => suma + l.subtotal, 0));
    if (!Number.isFinite(total) || total <= 0 || total > MAX_MONTO) {
      throw new Error('MONTO_INVALIDO');
    }

    const desglose = desglosePagoCompra(
      compra.formaPago,
      total,
      compra.montoEfectivo,
      compra.montoDigital
    );
    if (!desglose) {
      throw new Error(
        compra.formaPago === 'mixto' ? 'MONTO_PAGO_INVALIDO' : 'FORMA_PAGO_INVALIDA'
      );
    }

    if (desglose.efectivo > 0) {
      const efectivo = await calcularEfectivoLocal(db);
      if (desglose.efectivo > efectivo + EPSILON) throw new Error('SALDO_INSUFICIENTE');
    }
    if (desglose.digital > 0) {
      const digital = await calcularDigitalLocal(db);
      if (desglose.digital > digital + EPSILON) throw new Error('SALDO_INSUFICIENTE');
    }

    let proveedorId: number | null = null;
    let proveedorNombre: string | null = null;
    if (compra.proveedorId !== undefined && compra.proveedorId !== null) {
      if (!Number.isInteger(compra.proveedorId) || compra.proveedorId <= 0) {
        throw new Error('PROVEEDOR_INVALIDO');
      }
      const proveedor = await db.getFirstAsync<{ id: number; nombre: string }>(
        `SELECT id, nombre FROM proveedores
         WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
        empresaId,
        compra.proveedorId
      );
      if (!proveedor) throw new Error('PROVEEDOR_NO_ENCONTRADO');
      proveedorId = proveedor.id;
      proveedorNombre = proveedor.nombre;
    }

    const turnoId = await turnoAbiertoId(db, empresaId);
    const ahora = ahoraIso();
    const compraUuid = nuevoUuid();

    const resCompra = await db.runAsync(
      `INSERT INTO compras
         (uuid, empresa_id, usuario_id, fecha, forma_pago, total,
          monto_efectivo, monto_digital, proveedor_id, proveedor_nombre,
          version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      compraUuid,
      empresaId,
      compra.usuarioId,
      fecha,
      compra.formaPago,
      total,
      desglose.efectivo,
      desglose.digital,
      proveedorId,
      proveedorNombre,
      ahora,
      ahora
    );
    const compraId = resCompra.lastInsertRowId;

    for (const linea of lineas) {
      await db.runAsync(
        `INSERT INTO compra_items
           (uuid, empresa_id, compra_id, producto_id, nombre, cantidad,
            costo_unitario, costo_anterior, subtotal, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        nuevoUuid(),
        empresaId,
        compraId,
        linea.producto.id,
        linea.producto.nombre,
        linea.cantidad,
        linea.costoUnitario,
        linea.costoAnterior,
        linea.subtotal,
        ahora,
        ahora
      );

      await db.runAsync(
        `UPDATE productos
         SET stock = stock + ?, costo_unitario = ?, version = version + 1,
             updated_at = ?
         WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
        linea.cantidad,
        linea.costoUnitario,
        ahora,
        empresaId,
        linea.producto.id
      );

      await registrarMovimientoLocal(db, {
        productoId: linea.producto.id,
        productoUuid: linea.productoUuid,
        tipo: 'entrada',
        cantidad: linea.cantidad,
        referenciaTipo: 'compra',
        referenciaId: compraUuid,
        usuarioId: compra.usuarioId,
        turnoId,
        // El servidor suma el stock dentro de `compra`; encolar además el
        // movimiento lo duplicaría.
        sincronizar: false,
      });
    }

    if (desglose.efectivo > 0) {
      const resMov = await db.runAsync(
        `INSERT INTO movimientos_caja
           (uuid, empresa_id, turno_id, usuario_id, dispositivo_id, tipo, monto,
            descripcion, gasto_id, compra_id, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'compra', ?, 'Compra de mercancía', NULL, ?, 1,
                 ?, ?)`,
        nuevoUuid(),
        empresaId,
        turnoId,
        compra.usuarioId,
        contexto.deviceId,
        desglose.efectivo,
        compraUuid,
        fecha,
        ahora
      );
      // Prioridad 3: la compra (prioridad 2) debe existir en el servidor antes
      // de sincronizar el movimiento que la referencia.
      await encolarMovimientoCajaUpsert(db, resMov.lastInsertRowId);
    }

    await encolarCompra(db, compraId);

    const fila = await db.getFirstAsync<FilaCompra>(
      `SELECT ${CAMPOS_COMPRA}
       FROM compras c
       LEFT JOIN usuarios u ON u.id = c.usuario_id
       WHERE c.empresa_id = ? AND c.id = ?`,
      empresaId,
      compraId
    );
    const items = await db.getAllAsync<FilaCompraItem>(
      `SELECT ${CAMPOS_ITEM} FROM compra_items
       WHERE empresa_id = ? AND compra_id = ? ORDER BY id`,
      empresaId,
      compraId
    );
    creada = fila ? A_COMPRA(fila, items.map(A_ITEM)) : null;
  });

  if (!creada) throw new Error('COMPRA_NO_CREADA');
  pedirSyncAhora();
  return creada;
}

/**
 * Anula una compra: revierte stock, saldos y, cuando el costo actual sigue
 * siendo el de esa compra, restaura el costo anterior. Todo es atómico.
 */
export async function anularCompra(
  db: SQLiteDatabase,
  compraId: number,
  usuarioId: number,
  motivo?: string | null
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const contexto = await obtenerContextoLocal(db);
    const empresaId = contexto.empresaId;
    await exigirAdmin(db, empresaId, usuarioId);

    const textMotivo = motivo?.trim() ?? '';
    if (textMotivo.length > MAX_MOTIVO) throw new Error('MOTIVO_INVALIDO');

    const compra = await db.getFirstAsync<{
      id: number;
      uuid: string;
      fecha: string;
    }>(
      `SELECT id, uuid, fecha FROM compras
       WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
      empresaId,
      compraId
    );
    if (!compra?.uuid) throw new Error('COMPRA_NO_ENCONTRADA');

    const items = await db.getAllAsync<FilaCompraItem>(
      `SELECT ${CAMPOS_ITEM} FROM compra_items
       WHERE empresa_id = ? AND compra_id = ? ORDER BY id`,
      empresaId,
      compraId
    );

    const productos = new Map<number, FilaProductoCompra>();
    const requerido = new Map<number, number>();
    for (const item of items) {
      if (item.producto_id == null) throw new Error('PRODUCTO_INVALIDO');
      if (!productos.has(item.producto_id)) {
        const producto = await db.getFirstAsync<FilaProductoCompra>(
          `SELECT id, uuid, nombre, stock, costo_unitario
           FROM productos
           WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
          empresaId,
          item.producto_id
        );
        if (!producto) throw new Error('PRODUCTO_INVALIDO');
        if (!producto.uuid) throw new Error('IDENTIDAD_INCOMPLETA');
        productos.set(producto.id, producto);
      }
      requerido.set(
        item.producto_id,
        (requerido.get(item.producto_id) ?? 0) + item.cantidad
      );
    }

    // Validar todo antes de mutar: si algún producto no alcanza, no se toca nada.
    for (const [productoId, cantidad] of requerido) {
      const producto = productos.get(productoId)!;
      if (producto.stock < cantidad) throw new Error('STOCK_INSUFICIENTE');
    }

    const turnoId = await turnoAbiertoId(db, empresaId);
    const ahora = ahoraIso();

    for (const item of items) {
      const producto = productos.get(item.producto_id!)!;
      const costoActual = producto.costo_unitario;
      const coincide =
        costoActual != null &&
        Math.abs(costoActual - item.costo_unitario) < EPSILON;
      const nuevoCosto = coincide ? item.costo_anterior : costoActual;

      await db.runAsync(
        `UPDATE productos
         SET stock = stock - ?, costo_unitario = ?, version = version + 1,
             updated_at = ?
         WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
        item.cantidad,
        nuevoCosto,
        ahora,
        empresaId,
        producto.id
      );
      // Reflejar el cambio en el ejemplar en memoria por si hay más líneas.
      producto.stock -= item.cantidad;
      producto.costo_unitario = nuevoCosto;

      await registrarMovimientoLocal(db, {
        productoId: producto.id,
        productoUuid: producto.uuid!,
        tipo: 'salida',
        cantidad: -item.cantidad,
        referenciaTipo: 'compra',
        referenciaId: compra.uuid,
        usuarioId,
        turnoId,
        sincronizar: false,
      });
    }

    const movimientos = await db.getAllAsync<{ id: number }>(
      `SELECT id FROM movimientos_caja
       WHERE empresa_id = ? AND compra_id = ? AND deleted_at IS NULL`,
      empresaId,
      compra.uuid
    );
    for (const movimiento of movimientos) {
      await db.runAsync(
        `UPDATE movimientos_caja
         SET deleted_at = ?, version = version + 1, updated_at = ?
         WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
        ahora,
        ahora,
        empresaId,
        movimiento.id
      );
      await encolarMovimientoCajaUpsert(db, movimiento.id);
    }

    await db.runAsync(
      `UPDATE compras
       SET deleted_at = ?, version = version + 1, updated_at = ?
       WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
      ahora,
      ahora,
      empresaId,
      compraId
    );

    await encolarCompraAnulacion(db, compraId, usuarioId, textMotivo || null);
  });

  pedirSyncAhora();
}

export async function listarCompras(db: SQLiteDatabase): Promise<Compra[]> {
  const contexto = await obtenerContextoLocal(db);
  const empresaId = contexto.empresaId;
  const filas = await db.getAllAsync<FilaCompra>(
    `SELECT ${CAMPOS_COMPRA}
     FROM compras c
     LEFT JOIN usuarios u ON u.id = c.usuario_id
     WHERE c.empresa_id = ?
     ORDER BY c.fecha DESC, c.id DESC`,
    empresaId
  );
  if (filas.length === 0) return [];

  const items = await db.getAllAsync<FilaCompraItem>(
    `SELECT ci.id, ci.uuid, ci.compra_id, ci.producto_id, ci.nombre,
            ci.cantidad, ci.costo_unitario, ci.costo_anterior, ci.subtotal
     FROM compra_items ci
     JOIN compras c ON c.id = ci.compra_id
     WHERE c.empresa_id = ?
     ORDER BY ci.id`,
    empresaId
  );
  const porCompra = new Map<number, CompraItem[]>();
  for (const item of items) {
    const lista = porCompra.get(item.compra_id) ?? [];
    lista.push(A_ITEM(item));
    porCompra.set(item.compra_id, lista);
  }
  return filas.map((fila) => A_COMPRA(fila, porCompra.get(fila.id) ?? []));
}

export async function obtenerCompra(
  db: SQLiteDatabase,
  compraId: number
): Promise<Compra | null> {
  const contexto = await obtenerContextoLocal(db);
  const empresaId = contexto.empresaId;
  const fila = await db.getFirstAsync<FilaCompra>(
    `SELECT ${CAMPOS_COMPRA}
     FROM compras c
     LEFT JOIN usuarios u ON u.id = c.usuario_id
     WHERE c.empresa_id = ? AND c.id = ?`,
    empresaId,
    compraId
  );
  if (!fila) return null;
  const items = await db.getAllAsync<FilaCompraItem>(
    `SELECT ${CAMPOS_ITEM} FROM compra_items
     WHERE empresa_id = ? AND compra_id = ? ORDER BY id`,
    empresaId,
    compraId
  );
  return A_COMPRA(fila, items.map(A_ITEM));
}

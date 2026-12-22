import type { SQLiteDatabase } from 'expo-sqlite';
import type { MovimientoCaja, TipoMovimientoCaja } from '../../types';
import { claveDiaLocal } from '../../utils/fechas';
import { obtenerContextoLocal } from '../contexto';
import {
  actualizarMovimientoCaja as actualizarMovimientoCajaRepo,
  crearMovimientoCaja,
  eliminarMovimientoCaja,
  obtenerMovimientoCaja as obtenerMovimientoCajaRepo,
} from './cierre';
import {
  calcularDigitalDesde,
  calcularEfectivoDesde,
  puedeExtraer,
  redondearCapital,
  valorarInventario,
  type DatosEfectivo,
  type ProductoInventarioCapital,
  type ValorInventario,
} from './capitalCalculos';

export {
  calcularDigitalDesde,
  calcularEfectivoDesde,
  puedeExtraer,
  redondearCapital,
  valorarInventario,
} from './capitalCalculos';
export type {
  DatosEfectivo,
  ProductoInventarioCapital,
  ValorInventario,
} from './capitalCalculos';

/**
 * CAPITAL DEL NEGOCIO
 *
 * Reutiliza el libro existente de caja (`movimientos_caja`) y las ventas /
 * gastos ya registrados. No crea tablas ni saldos paralelos: los importes se
 * derivan de los datos reales del negocio.
 *
 * Reglas que respeta este módulo:
 *  - Una venta NO es una inyección de capital.
 *  - Una inyección del propietario NO es una venta.
 *  - Una extracción personal NO es un gasto operativo.
 *  - El inventario se valora a precio de venta y, aparte, a costo.
 *  - El valor del inventario NO se suma al efectivo: son componentes distintos.
 *  - Los gastos pagados en efectivo ya están en `movimientos_caja` (tipo
 *    `gasto`); los pagados por otra vía se descuentan del dinero digital.
 *    Nunca se cuenta dos veces el mismo movimiento.
 */

export interface ResumenCapital extends ValorInventario {
  efectivo: number;
  digital: number;
  capitalTotal: number;
  semillaCaja: number;
  ventasEfectivo: number;
  ventasDigital: number;
  entradasCapital: number;
  retirosCapital: number;
  gastosCaja: number;
  comprasCaja: number;
  otrasSalidas: number;
  gastosDigitales: number;
  comprasDigitales: number;
  porFormaDigital: { formaPago: string; total: number }[];
  productos: ProductoInventarioCapital[];
}

interface FilaMovimientoCapital {
  id: number;
  uuid: string;
  turno_id: number | null;
  usuario_id: number | null;
  tipo: string;
  monto: number;
  descripcion: string;
  gasto_id: number | null;
  compra_id: string | null;
  version: number;
  deleted_at: string | null;
  created_at: string;
  usuario_nombre: string | null;
}

export interface MovimientoCapital extends MovimientoCaja {
  createdAt: string;
  usuarioNombre: string | null;
}

const A_MOVIMIENTO_CAPITAL = (f: FilaMovimientoCapital): MovimientoCapital => ({
  id: f.id,
  uuid: f.uuid,
  turnoId: f.turno_id,
  usuarioId: f.usuario_id,
  tipo: f.tipo as TipoMovimientoCaja,
  monto: f.monto,
  descripcion: f.descripcion,
  gastoId: f.gasto_id,
  compraId: f.compra_id,
  version: f.version,
  deletedAt: f.deleted_at,
  createdAt: f.created_at,
  usuarioNombre: f.usuario_nombre,
});

const TIPOS_CAPITAL: ReadonlyArray<TipoMovimientoCaja> = [
  'entrada',
  'retiro',
  'otra_salida',
];

async function leerDatosEfectivo(
  db: SQLiteDatabase,
  empresaId: string
): Promise<DatosEfectivo> {
  const semilla = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(monto), 0) AS total FROM (
       SELECT fondo_inicial AS monto FROM (
         SELECT fondo_inicial,
                ROW_NUMBER() OVER (PARTITION BY device_id ORDER BY apertura ASC, id ASC) AS rn
         FROM turnos_caja
         WHERE empresa_id = ?
       )
       WHERE rn = 1
     )`,
    empresaId
  );

  const ventas = await db.getFirstAsync<{ efectivo: number }>(
    `SELECT COALESCE(SUM(monto_efectivo), 0) AS efectivo
     FROM ventas WHERE empresa_id = ? AND anulada = 0`,
    empresaId
  );

  const movimientos = await db.getAllAsync<{ tipo: string; total: number }>(
    `SELECT tipo, COALESCE(SUM(monto), 0) AS total
     FROM movimientos_caja
     WHERE empresa_id = ? AND deleted_at IS NULL
     GROUP BY tipo`,
    empresaId
  );
  const totalTipo = (tipo: TipoMovimientoCaja) =>
    movimientos
      .filter((fila) => fila.tipo === tipo)
      .reduce((suma, fila) => suma + fila.total, 0);

  return {
    semilla: semilla?.total ?? 0,
    ventasEfectivo: ventas?.efectivo ?? 0,
    entradas: totalTipo('entrada'),
    retiros: totalTipo('retiro'),
    gastosCaja: totalTipo('gasto'),
    comprasCaja: totalTipo('compra'),
    otrasSalidas: totalTipo('otra_salida'),
  };
}

/** Efectivo disponible calculado con el libro real de caja. */
export async function calcularEfectivoLocal(db: SQLiteDatabase): Promise<number> {
  const contexto = await obtenerContextoLocal(db);
  return calcularEfectivoDesde(await leerDatosEfectivo(db, contexto.empresaId));
}

/** Dinero digital disponible: cobros electrónicos menos gastos y compras digitales. */
export async function calcularDigitalLocal(db: SQLiteDatabase): Promise<number> {
  const contexto = await obtenerContextoLocal(db);
  const empresaId = contexto.empresaId;
  const [ventas, gastos, compras] = await Promise.all([
    db.getFirstAsync<{ digital: number }>(
      `SELECT COALESCE(SUM(monto_digital), 0) AS digital
       FROM ventas WHERE empresa_id = ? AND anulada = 0`,
      empresaId
    ),
    db.getFirstAsync<{ total: number }>(
      `SELECT COALESCE(SUM(monto), 0) AS total
       FROM gastos
       WHERE empresa_id = ? AND deleted_at IS NULL AND forma_pago <> 'efectivo'`,
      empresaId
    ),
    db.getFirstAsync<{ total: number }>(
      `SELECT COALESCE(SUM(monto_digital), 0) AS total
       FROM compras
       WHERE empresa_id = ? AND deleted_at IS NULL AND monto_digital > 0`,
      empresaId
    ),
  ]);
  return calcularDigitalDesde(
    ventas?.digital ?? 0,
    gastos?.total ?? 0,
    compras?.total ?? 0
  );
}

async function leerProductosInventario(
  db: SQLiteDatabase,
  empresaId: string
): Promise<ProductoInventarioCapital[]> {
  const filas = await db.getAllAsync<{
    id: number;
    nombre: string;
    emoji: string;
    precio: number;
    costo_unitario: number | null;
    stock: number;
  }>(
    `SELECT id, nombre, emoji, precio, costo_unitario, stock
     FROM productos
     WHERE empresa_id = ? AND activo = 1 AND deleted_at IS NULL AND stock > 0
     ORDER BY nombre COLLATE NOCASE`,
    empresaId
  );

  return filas.map((fila) => ({
    productoId: fila.id,
    nombre: fila.nombre,
    emoji: fila.emoji,
    cantidad: fila.stock,
    precio: fila.precio,
    costo: fila.costo_unitario ?? null,
    valorVenta: redondearCapital(fila.stock * fila.precio),
    valorCosto: redondearCapital(fila.stock * (fila.costo_unitario ?? 0)),
  }));
}

/**
 * Foto actual del capital del negocio. Los saldos son acumulados reales; el
 * período no altera la foto, solo el historial y las gráficas.
 */
export async function calcularCapitalLocal(
  db: SQLiteDatabase
): Promise<ResumenCapital> {
  const contexto = await obtenerContextoLocal(db);
  const empresaId = contexto.empresaId;

  const [
    datosEfectivo,
    digitalFila,
    gastosDigitalesFila,
    comprasDigitalesFila,
    porForma,
    productos,
  ] = await Promise.all([
      leerDatosEfectivo(db, empresaId),
      db.getFirstAsync<{ digital: number }>(
        `SELECT COALESCE(SUM(monto_digital), 0) AS digital
         FROM ventas WHERE empresa_id = ? AND anulada = 0`,
        empresaId
      ),
      db.getFirstAsync<{ total: number }>(
        `SELECT COALESCE(SUM(monto), 0) AS total
         FROM gastos
         WHERE empresa_id = ? AND deleted_at IS NULL AND forma_pago <> 'efectivo'`,
        empresaId
      ),
      db.getFirstAsync<{ total: number }>(
        `SELECT COALESCE(SUM(monto_digital), 0) AS total
         FROM compras
         WHERE empresa_id = ? AND deleted_at IS NULL AND monto_digital > 0`,
        empresaId
      ),
      db.getAllAsync<{ formaPago: string; total: number }>(
        `SELECT forma_pago AS formaPago, COALESCE(SUM(monto_digital), 0) AS total
         FROM ventas
         WHERE empresa_id = ? AND anulada = 0
         GROUP BY forma_pago
         HAVING total > 0
         ORDER BY total DESC`,
        empresaId
      ),
      leerProductosInventario(db, empresaId),
    ]);

  const ventasDigital = digitalFila?.digital ?? 0;
  const gastosDigitales = gastosDigitalesFila?.total ?? 0;
  const comprasDigitales = comprasDigitalesFila?.total ?? 0;
  const efectivo = calcularEfectivoDesde(datosEfectivo);
  const digital = calcularDigitalDesde(ventasDigital, gastosDigitales, comprasDigitales);
  const inventario = valorarInventario(productos);

  return {
    efectivo,
    digital,
    capitalTotal: redondearCapital(efectivo + digital + inventario.valorVenta),
    semillaCaja: redondearCapital(datosEfectivo.semilla),
    ventasEfectivo: redondearCapital(datosEfectivo.ventasEfectivo),
    ventasDigital: redondearCapital(ventasDigital),
    entradasCapital: redondearCapital(datosEfectivo.entradas),
    retirosCapital: redondearCapital(datosEfectivo.retiros),
    gastosCaja: redondearCapital(datosEfectivo.gastosCaja),
    comprasCaja: redondearCapital(datosEfectivo.comprasCaja),
    otrasSalidas: redondearCapital(datosEfectivo.otrasSalidas),
    gastosDigitales: redondearCapital(gastosDigitales),
    comprasDigitales: redondearCapital(comprasDigitales),
    porFormaDigital: porForma.map((fila) => ({
      formaPago: fila.formaPago,
      total: redondearCapital(fila.total),
    })),
    productos,
    ...inventario,
  };
}

export async function listarMovimientosCapital(
  db: SQLiteDatabase,
  desde: string,
  hasta: string,
  limite = 500
): Promise<MovimientoCapital[]> {
  const contexto = await obtenerContextoLocal(db);
  const filas = await db.getAllAsync<FilaMovimientoCapital>(
    `SELECT m.id, m.uuid, m.turno_id, m.usuario_id, m.tipo, m.monto,
            m.descripcion, m.gasto_id, m.compra_id, m.version, m.deleted_at, m.created_at,
            u.nombre AS usuario_nombre
     FROM movimientos_caja m
     LEFT JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.empresa_id = ? AND m.deleted_at IS NULL
       AND m.tipo IN ('entrada', 'retiro', 'otra_salida')
       AND m.created_at >= ? AND m.created_at < ?
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT ?`,
    contexto.empresaId,
    desde,
    hasta,
    limite
  );
  return filas.map(A_MOVIMIENTO_CAPITAL);
}

export interface ResumenEfectivoPeriodo {
  ventasEfectivo: number;
  inyecciones: number;
  extracciones: number;
  gastosCaja: number;
  comprasCaja: number;
  otrasSalidas: number;
  fondoInicial: number;
}

export async function resumenEfectivoPeriodo(
  db: SQLiteDatabase,
  desde: string,
  hasta: string
): Promise<ResumenEfectivoPeriodo> {
  const contexto = await obtenerContextoLocal(db);
  const empresaId = contexto.empresaId;

  const ventas = await db.getFirstAsync<{ efectivo: number }>(
    `SELECT COALESCE(SUM(monto_efectivo), 0) AS efectivo
     FROM ventas
     WHERE empresa_id = ? AND anulada = 0 AND fecha_iso >= ? AND fecha_iso < ?`,
    empresaId,
    desde,
    hasta
  );

  const movimientos = await db.getAllAsync<{ tipo: string; total: number }>(
    `SELECT tipo, COALESCE(SUM(monto), 0) AS total
     FROM movimientos_caja
     WHERE empresa_id = ? AND deleted_at IS NULL AND created_at >= ? AND created_at < ?
     GROUP BY tipo`,
    empresaId,
    desde,
    hasta
  );
  const totalTipo = (tipo: string) =>
    movimientos
      .filter((fila) => fila.tipo === tipo)
      .reduce((suma, fila) => suma + fila.total, 0);

  const fondos = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(fondo_inicial), 0) AS total
     FROM turnos_caja
     WHERE empresa_id = ? AND apertura >= ? AND apertura < ?`,
    empresaId,
    desde,
    hasta
  );

  return {
    ventasEfectivo: redondearCapital(ventas?.efectivo ?? 0),
    inyecciones: redondearCapital(totalTipo('entrada')),
    extracciones: redondearCapital(totalTipo('retiro')),
    gastosCaja: redondearCapital(totalTipo('gasto')),
    comprasCaja: redondearCapital(totalTipo('compra')),
    otrasSalidas: redondearCapital(totalTipo('otra_salida')),
    fondoInicial: redondearCapital(fondos?.total ?? 0),
  };
}

export interface ResumenDigitalPeriodo {
  cobros: number;
  gastos: number;
  compras: number;
  porForma: { formaPago: string; total: number }[];
}

export async function resumenDigitalPeriodo(
  db: SQLiteDatabase,
  desde: string,
  hasta: string
): Promise<ResumenDigitalPeriodo> {
  const contexto = await obtenerContextoLocal(db);
  const empresaId = contexto.empresaId;

  const cobros = await db.getFirstAsync<{ digital: number }>(
    `SELECT COALESCE(SUM(monto_digital), 0) AS digital
     FROM ventas
     WHERE empresa_id = ? AND anulada = 0 AND fecha_iso >= ? AND fecha_iso < ?`,
    empresaId,
    desde,
    hasta
  );

  const gastos = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(monto), 0) AS total
     FROM gastos
     WHERE empresa_id = ? AND deleted_at IS NULL AND forma_pago <> 'efectivo'
       AND fecha >= ? AND fecha < ?`,
    empresaId,
    desde,
    hasta
  );

  const compras = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(monto_digital), 0) AS total
     FROM compras
     WHERE empresa_id = ? AND deleted_at IS NULL AND monto_digital > 0
       AND fecha >= ? AND fecha < ?`,
    empresaId,
    desde,
    hasta
  );

  const porForma = await db.getAllAsync<{ formaPago: string; total: number }>(
    `SELECT forma_pago AS formaPago, COALESCE(SUM(monto_digital), 0) AS total
     FROM ventas
     WHERE empresa_id = ? AND anulada = 0 AND fecha_iso >= ? AND fecha_iso < ?
     GROUP BY forma_pago
     HAVING total > 0
     ORDER BY total DESC`,
    empresaId,
    desde,
    hasta
  );

  return {
    cobros: redondearCapital(cobros?.digital ?? 0),
    gastos: redondearCapital(gastos?.total ?? 0),
    compras: redondearCapital(compras?.total ?? 0),
    porForma: porForma.map((fila) => ({
      formaPago: fila.formaPago,
      total: redondearCapital(fila.total),
    })),
  };
}

export type TipoFlujo = 'venta' | TipoMovimientoCaja;

export interface FlujoCapital {
  clave: string;
  tipo: TipoFlujo;
  monto: number;
  descripcion: string;
  fecha: string;
  usuarioNombre: string | null;
}

/** Movimientos que afectaron al efectivo: ventas en efectivo y movimientos de caja. */
export async function listarFlujosEfectivo(
  db: SQLiteDatabase,
  desde: string,
  hasta: string,
  limite = 300
): Promise<FlujoCapital[]> {
  const contexto = await obtenerContextoLocal(db);
  const empresaId = contexto.empresaId;

  const filas = await db.getAllAsync<{
    clave: string;
    tipo: string;
    monto: number;
    descripcion: string;
    fecha: string;
    usuario_nombre: string | null;
  }>(
    `SELECT 'venta:' || COALESCE(v.uuid, 'id:' || v.id) AS clave, 'venta' AS tipo, v.monto_efectivo AS monto,
            'Venta #' || v.numero AS descripcion, v.fecha_iso AS fecha,
            u.nombre AS usuario_nombre
     FROM ventas v
     LEFT JOIN usuarios u ON u.id = v.usuario_id
     WHERE v.empresa_id = ? AND v.anulada = 0 AND v.monto_efectivo > 0
       AND v.fecha_iso >= ? AND v.fecha_iso < ?
     UNION ALL
     SELECT 'mov:' || m.uuid AS clave, m.tipo AS tipo, m.monto AS monto,
            m.descripcion AS descripcion, m.created_at AS fecha,
            u.nombre AS usuario_nombre
     FROM movimientos_caja m
     LEFT JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.empresa_id = ? AND m.deleted_at IS NULL
       AND m.created_at >= ? AND m.created_at < ?
     ORDER BY fecha DESC
     LIMIT ?`,
    empresaId,
    desde,
    hasta,
    empresaId,
    desde,
    hasta,
    limite
  );

  return filas.map((fila) => ({
    clave: fila.clave,
    tipo: fila.tipo as TipoFlujo,
    monto: redondearCapital(fila.monto),
    descripcion: fila.descripcion,
    fecha: fila.fecha,
    usuarioNombre: fila.usuario_nombre,
  }));
}

/** Cobros y pagos electrónicos del período. */
export async function listarFlujosDigital(
  db: SQLiteDatabase,
  desde: string,
  hasta: string,
  limite = 300
): Promise<FlujoCapital[]> {
  const contexto = await obtenerContextoLocal(db);
  const empresaId = contexto.empresaId;

  const filas = await db.getAllAsync<{
    clave: string;
    tipo: string;
    monto: number;
    descripcion: string;
    fecha: string;
    usuario_nombre: string | null;
  }>(
    `SELECT 'venta:' || COALESCE(v.uuid, 'id:' || v.id) AS clave, 'venta' AS tipo, v.monto_digital AS monto,
            'Venta #' || v.numero AS descripcion, v.fecha_iso AS fecha,
            u.nombre AS usuario_nombre
     FROM ventas v
     LEFT JOIN usuarios u ON u.id = v.usuario_id
     WHERE v.empresa_id = ? AND v.anulada = 0 AND v.monto_digital > 0
       AND v.fecha_iso >= ? AND v.fecha_iso < ?
     UNION ALL
     SELECT 'gasto:' || COALESCE(g.uuid, 'id:' || g.id) AS clave, 'gasto' AS tipo, g.monto AS monto,
            g.concepto AS descripcion, g.fecha AS fecha,
            NULL AS usuario_nombre
     FROM gastos g
     WHERE g.empresa_id = ? AND g.deleted_at IS NULL AND g.forma_pago <> 'efectivo'
       AND g.fecha >= ? AND g.fecha < ?
     UNION ALL
     SELECT 'compra:' || COALESCE(c.uuid, 'id:' || c.id) AS clave, 'compra' AS tipo,
            c.monto_digital AS monto, 'Compra de mercancía' AS descripcion, c.fecha AS fecha,
            u.nombre AS usuario_nombre
     FROM compras c
     LEFT JOIN usuarios u ON u.id = c.usuario_id
     WHERE c.empresa_id = ? AND c.deleted_at IS NULL AND c.monto_digital > 0
       AND c.fecha >= ? AND c.fecha < ?
     ORDER BY fecha DESC
     LIMIT ?`,
    empresaId,
    desde,
    hasta,
    empresaId,
    desde,
    hasta,
    empresaId,
    desde,
    hasta,
    limite
  );

  return filas.map((fila) => ({
    clave: fila.clave,
    tipo: fila.tipo as TipoFlujo,
    monto: redondearCapital(fila.monto),
    descripcion: fila.descripcion,
    fecha: fila.fecha,
    usuarioNombre: fila.usuario_nombre,
  }));
}

export interface PuntoEvolucion {
  dia: string;
  efectivo: number;
  digital: number;
}

/**
 * Evolución diaria del efectivo y del dinero digital. Se construye desde el
 * libro completo de movimientos, por lo que no inventa saldos: cada día suma
 * exactamente lo que entró y salió. El inventario no se incluye porque no se
 * guarda su valor histórico (precios y existencias pasados).
 */
export async function evolucionCapital(
  db: SQLiteDatabase,
  desde: string,
  hasta: string
): Promise<PuntoEvolucion[]> {
  const contexto = await obtenerContextoLocal(db);
  const empresaId = contexto.empresaId;

  const [semillas, ventas, gastos, comprasDigitales, movimientos] = await Promise.all([
    db.getAllAsync<{ dia: string; monto: number }>(
      `SELECT dia, monto FROM (
         SELECT date(apertura, 'localtime') AS dia, fondo_inicial AS monto,
                ROW_NUMBER() OVER (PARTITION BY device_id ORDER BY apertura ASC, id ASC) AS rn
         FROM turnos_caja
         WHERE empresa_id = ?
       )
       WHERE rn = 1`,
      empresaId
    ),
    db.getAllAsync<{ dia: string; efectivo: number; digital: number }>(
      `SELECT date(fecha_iso, 'localtime') AS dia,
              COALESCE(SUM(monto_efectivo), 0) AS efectivo,
              COALESCE(SUM(monto_digital), 0) AS digital
       FROM ventas WHERE empresa_id = ? AND anulada = 0
       GROUP BY dia`,
      empresaId
    ),
    db.getAllAsync<{ dia: string; total: number }>(
      `SELECT date(fecha, 'localtime') AS dia, COALESCE(SUM(monto), 0) AS total
       FROM gastos
       WHERE empresa_id = ? AND deleted_at IS NULL AND forma_pago <> 'efectivo'
       GROUP BY dia`,
      empresaId
    ),
    db.getAllAsync<{ dia: string; total: number }>(
      `SELECT date(fecha, 'localtime') AS dia, COALESCE(SUM(monto_digital), 0) AS total
       FROM compras
       WHERE empresa_id = ? AND deleted_at IS NULL AND monto_digital > 0
       GROUP BY dia`,
      empresaId
    ),
    db.getAllAsync<{ dia: string; tipo: string; total: number }>(
      `SELECT date(created_at, 'localtime') AS dia, tipo, COALESCE(SUM(monto), 0) AS total
       FROM movimientos_caja
       WHERE empresa_id = ? AND deleted_at IS NULL
       GROUP BY dia, tipo`,
      empresaId
    ),
  ]);

  const deltaEfectivo = new Map<string, number>();
  const deltaDigital = new Map<string, number>();
  const sumar = (mapa: Map<string, number>, dia: string, valor: number) =>
    mapa.set(dia, (mapa.get(dia) ?? 0) + valor);

  for (const semilla of semillas) sumar(deltaEfectivo, semilla.dia, semilla.monto);
  for (const venta of ventas) {
    sumar(deltaEfectivo, venta.dia, venta.efectivo);
    sumar(deltaDigital, venta.dia, venta.digital);
  }
  for (const gasto of gastos) sumar(deltaDigital, gasto.dia, -gasto.total);
  for (const compra of comprasDigitales) sumar(deltaDigital, compra.dia, -compra.total);
  for (const movimiento of movimientos) {
    const signo = movimiento.tipo === 'entrada' ? 1 : -1;
    sumar(deltaEfectivo, movimiento.dia, signo * movimiento.total);
  }

  const inicio = new Date(desde);
  const fin = new Date(hasta);
  const claveInicio = claveDiaLocal(inicio);

  let efectivo = 0;
  let digital = 0;
  for (const [dia, valor] of deltaEfectivo) {
    if (dia < claveInicio) efectivo += valor;
  }
  for (const [dia, valor] of deltaDigital) {
    if (dia < claveInicio) digital += valor;
  }

  const puntos: PuntoEvolucion[] = [];
  const cursor = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate(), 12);
  while (cursor < fin) {
    const dia = claveDiaLocal(cursor);
    efectivo += deltaEfectivo.get(dia) ?? 0;
    digital += deltaDigital.get(dia) ?? 0;
    puntos.push({
      dia,
      efectivo: redondearCapital(efectivo),
      digital: redondearCapital(digital),
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return puntos;
}

export interface MovimientoCapitalInput {
  tipo: Extract<TipoMovimientoCaja, 'entrada' | 'retiro' | 'otra_salida'>;
  monto: number;
  descripcion: string;
  usuarioId: number | null;
  turnoId: number | null;
  /** Identificador idempotente generado por el formulario. */
  uuid?: string;
}

/** Registra una inyección/extracción. Valida el saldo antes de una salida. */
export async function registrarMovimientoCapital(
  db: SQLiteDatabase,
  input: MovimientoCapitalInput
): Promise<MovimientoCaja> {
  const monto = redondearCapital(input.monto);
  if (!(monto > 0)) throw new Error('MONTO_INVALIDO');
  if (!TIPOS_CAPITAL.includes(input.tipo)) throw new Error('TIPO_INVALIDO');

  if (input.tipo !== 'entrada') {
    const saldo = await calcularEfectivoLocal(db);
    if (!puedeExtraer(saldo, monto)) throw new Error('SALDO_INSUFICIENTE');
  }

  return crearMovimientoCaja(db, {
    turnoId: input.turnoId,
    usuarioId: input.usuarioId,
    tipo: input.tipo,
    monto,
    descripcion: input.descripcion,
    uuid: input.uuid,
  });
}

/** Edita monto, tipo o descripción manteniendo la identidad y el rastro. */
export async function actualizarMovimientoCapital(
  db: SQLiteDatabase,
  movimientoId: number,
  input: {
    tipo: Extract<TipoMovimientoCaja, 'entrada' | 'retiro' | 'otra_salida'>;
    monto: number;
    descripcion: string;
  }
): Promise<MovimientoCaja> {
  const monto = redondearCapital(input.monto);
  if (!(monto > 0)) throw new Error('MONTO_INVALIDO');
  if (!TIPOS_CAPITAL.includes(input.tipo)) throw new Error('TIPO_INVALIDO');

  const actual = await obtenerMovimientoCajaRepo(db, movimientoId);
  if (!actual || actual.tipo === 'gasto' || actual.tipo === 'compra') {
    throw new Error('MOVIMIENTO_NO_ENCONTRADO');
  }

  if (input.tipo !== 'entrada') {
    const saldo = await calcularEfectivoLocal(db);
    const efectoAnterior =
      actual.tipo === 'entrada' ? actual.monto : -actual.monto;
    const disponible = redondearCapital(saldo - efectoAnterior);
    if (!puedeExtraer(disponible, monto)) throw new Error('SALDO_INSUFICIENTE');
  }

  return actualizarMovimientoCajaRepo(db, movimientoId, {
    tipo: input.tipo,
    monto,
    descripcion: input.descripcion,
  });
}

/** Anula (borrado lógico) un movimiento de capital. Nunca borra el histórico. */
export async function anularMovimientoCapital(
  db: SQLiteDatabase,
  movimientoId: number
): Promise<void> {
  const actual = await obtenerMovimientoCajaRepo(db, movimientoId);
  if (!actual || actual.tipo === 'gasto' || actual.tipo === 'compra') {
    throw new Error('MOVIMIENTO_NO_ENCONTRADO');
  }
  await eliminarMovimientoCaja(db, movimientoId);
}

export async function obtenerMovimientoCapital(
  db: SQLiteDatabase,
  movimientoId: number
): Promise<MovimientoCapital | null> {
  const contexto = await obtenerContextoLocal(db);
  const fila = await db.getFirstAsync<FilaMovimientoCapital>(
    `SELECT m.id, m.uuid, m.turno_id, m.usuario_id, m.tipo, m.monto,
            m.descripcion, m.gasto_id, m.compra_id, m.version, m.deleted_at, m.created_at,
            u.nombre AS usuario_nombre
     FROM movimientos_caja m
     LEFT JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.empresa_id = ? AND m.id = ? AND m.deleted_at IS NULL`,
    contexto.empresaId,
    movimientoId
  );
  return fila ? A_MOVIMIENTO_CAPITAL(fila) : null;
}

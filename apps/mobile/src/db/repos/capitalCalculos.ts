/**
 * Cálculos puros del módulo Capital del negocio.
 *
 * Este archivo no importa SQLite, React Native ni módulos nativos para poder
 * probarse directamente en Node. Lo usa `capital.ts` para derivar los saldos a
 * partir de los datos reales del negocio.
 */

export function redondearCapital(valor: number): number {
  return Math.round(valor * 100) / 100;
}

export interface DatosEfectivo {
  /** Fondo inicial con el que arrancó cada caja (semilla del efectivo). */
  semilla: number;
  /** Cobros en efectivo de ventas no anuladas. */
  ventasEfectivo: number;
  /** Inyecciones de capital del propietario. */
  entradas: number;
  /** Extracciones de capital del propietario. */
  retiros: number;
  /** Gastos operativos pagados en efectivo (movimientos tipo `gasto`). */
  gastosCaja: number;
  /** Compras de mercancía pagadas en efectivo (movimientos tipo `compra`). */
  comprasCaja: number;
  /** Otras salidas de efectivo registradas. */
  otrasSalidas: number;
}

/**
 * Efectivo físico disponible.
 * Las ventas en efectivo entran una sola vez; los gastos pagados en efectivo
 * ya viven en `movimientos_caja` (tipo `gasto`), por lo que no se restan dos
 * veces.
 */
export function calcularEfectivoDesde(datos: DatosEfectivo): number {
  return redondearCapital(
    datos.semilla +
      datos.ventasEfectivo +
      datos.entradas -
      datos.retiros -
      datos.gastosCaja -
      datos.comprasCaja -
      datos.otrasSalidas
  );
}

/** Dinero cobrado por medios electrónicos menos lo pagado por esa vía. */
export function calcularDigitalDesde(
  ventasDigital: number,
  gastosDigitales: number,
  comprasDigitales: number = 0
): number {
  return redondearCapital(ventasDigital - gastosDigitales - comprasDigitales);
}

export interface ProductoInventarioCapital {
  productoId: number;
  nombre: string;
  emoji: string;
  cantidad: number;
  precio: number;
  costo: number | null;
  valorVenta: number;
  valorCosto: number;
}

export interface ValorInventario {
  valorVenta: number;
  valorCosto: number;
  diferencia: number;
  productosConStock: number;
  productosSinCosto: number;
}

/**
 * Valora la mercancía disponible. Solo cuentan los productos con existencias
 * reales mayores que cero (los agotados quedan fuera aunque tengan precio
 * histórico). Los productos sin costo no aportan al valor de costo: se cuentan
 * aparte en lugar de inventar un costo.
 */
export function valorarInventario(
  productos: Array<{ cantidad: number; precio: number; costo: number | null }>
): ValorInventario {
  let valorVenta = 0;
  let valorCosto = 0;
  let productosConStock = 0;
  let productosSinCosto = 0;

  for (const producto of productos) {
    if (!(producto.cantidad > 0)) continue;
    productosConStock += 1;
    valorVenta += producto.cantidad * producto.precio;
    if (producto.costo === null || producto.costo === undefined) {
      productosSinCosto += 1;
    } else {
      valorCosto += producto.cantidad * producto.costo;
    }
  }

  const venta = redondearCapital(valorVenta);
  const costo = redondearCapital(valorCosto);
  return {
    valorVenta: venta,
    valorCosto: costo,
    diferencia: redondearCapital(venta - costo),
    productosConStock,
    productosSinCosto,
  };
}

/** Una salida solo es válida si existe saldo suficiente en caja. */
export function puedeExtraer(saldoEfectivo: number, monto: number): boolean {
  if (!Number.isFinite(monto) || monto <= 0) return false;
  return monto <= redondearCapital(saldoEfectivo) + 0.0001;
}

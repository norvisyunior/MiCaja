import {
  finDiaISO,
  finMesAnteriorISO,
  inicioDiaISO,
  inicioMesAnteriorISO,
  inicioMesISO,
  inicioSemanaISO,
} from './fechas';

/**
 * Utilidades de presentación del módulo Capital del negocio.
 * Se mantienen puras (sin React ni SQLite) para poder probarlas en Node.
 */

export type PeriodoCapital =
  | 'hoy'
  | 'semana'
  | 'mes'
  | 'mesAnterior'
  | 'personalizado';

export const PERIODOS_CAPITAL: { id: PeriodoCapital; etiqueta: string; corto: string }[] = [
  { id: 'hoy', etiqueta: 'Hoy', corto: 'Hoy' },
  { id: 'semana', etiqueta: 'Últimos 7 días', corto: '7 días' },
  { id: 'mes', etiqueta: 'Este mes', corto: 'Este mes' },
  { id: 'mesAnterior', etiqueta: 'Mes anterior', corto: 'Mes ant.' },
  { id: 'personalizado', etiqueta: 'Personalizado', corto: 'Otro' },
];

/**
 * Rango [desde, hasta) en ISO para un período predefinido.
 * `hasta` es exclusivo para que el filtro SQL sea `>= desde AND < hasta`.
 */
export function rangoPeriodoCapital(
  periodo: Exclude<PeriodoCapital, 'personalizado'>,
  ahora: Date = new Date()
): [string, string] {
  switch (periodo) {
    case 'hoy':
      return [inicioDiaISO(ahora), finDiaISO(ahora)];
    case 'semana':
      return [inicioSemanaISO(ahora), finDiaISO(ahora)];
    case 'mes':
      return [inicioMesISO(ahora), finDiaISO(ahora)];
    case 'mesAnterior':
      return [inicioMesAnteriorISO(ahora), finMesAnteriorISO(ahora)];
  }
}

function dosDigitos(valor: number): string {
  return String(valor).padStart(2, '0');
}

/** Convierte un ISO a `AAAA-MM-DD` en hora local. */
export function fechaATexto(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`;
}

/**
 * Convierte `AAAA-MM-DD` a un ISO local a medianoche. Devuelve `null` si la
 * fecha no existe (por ejemplo 2026-02-31).
 */
export function textoAFecha(texto: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto.trim());
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const fecha = new Date(anio, mes - 1, dia, 12);
  if (
    fecha.getFullYear() !== anio ||
    fecha.getMonth() !== mes - 1 ||
    fecha.getDate() !== dia
  ) {
    return null;
  }
  return fecha.toISOString();
}

/**
 * Rango `[inicio del día desde, inicio del día siguiente a hasta]` para un
 * filtro personalizado. `hasta` es inclusivo: elegir el mismo día en ambos
 * campos devuelve ese día completo. Devuelve `null` si alguna fecha no existe
 * o si la fecha final es anterior a la inicial.
 */
export function rangoPersonalizadoCapital(
  desdeTexto: string,
  hastaTexto: string
): [string, string] | null {
  if (!textoAFecha(desdeTexto) || !textoAFecha(hastaTexto)) return null;

  const inicioDelDia = (texto: string): Date => {
    const [anio, mes, dia] = texto.trim().split('-').map(Number);
    return new Date(anio, mes - 1, dia, 0, 0, 0, 0);
  };

  const inicio = inicioDelDia(desdeTexto);
  const fin = inicioDelDia(hastaTexto);
  if (inicio.getTime() > fin.getTime()) return null;

  const finExclusivo = new Date(fin);
  finExclusivo.setDate(finExclusivo.getDate() + 1);
  return [inicio.toISOString(), finExclusivo.toISOString()];
}

const NOMBRES_TIPO: Record<string, string> = {
  entrada: 'Inyección de efectivo',
  retiro: 'Extracción de efectivo',
  otra_salida: 'Otra salida de efectivo',
  gasto: 'Gasto operativo',
  compra: 'Compra de mercancía',
  venta: 'Venta en efectivo',
};

export function nombreMovimiento(tipo: string): string {
  return NOMBRES_TIPO[tipo] ?? tipo;
}

export type OrdenInventario =
  | 'mayorValor'
  | 'menorValor'
  | 'mayorCantidad'
  | 'menorCantidad';

export const ORDENES_INVENTARIO: { id: OrdenInventario; etiqueta: string }[] = [
  { id: 'mayorValor', etiqueta: 'Mayor valor' },
  { id: 'menorValor', etiqueta: 'Menor valor' },
  { id: 'mayorCantidad', etiqueta: 'Mayor cantidad' },
  { id: 'menorCantidad', etiqueta: 'Menor cantidad' },
];

/** Ordena una copia de los productos según el criterio elegido. */
export function ordenarInventario<
  T extends { valorVenta: number; cantidad: number },
>(productos: readonly T[], orden: OrdenInventario): T[] {
  const copia = [...productos];
  switch (orden) {
    case 'mayorValor':
      return copia.sort((a, b) => b.valorVenta - a.valorVenta);
    case 'menorValor':
      return copia.sort((a, b) => a.valorVenta - b.valorVenta);
    case 'mayorCantidad':
      return copia.sort((a, b) => b.cantidad - a.cantidad);
    case 'menorCantidad':
      return copia.sort((a, b) => a.cantidad - b.cantidad);
  }
}

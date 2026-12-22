import { rangoPersonalizadoCapital } from './capital';
import {
  finDiaISO,
  inicioDiaISO,
  inicioMesISO,
  inicioSemanaISO,
  rangoDiaLocalDesdeTexto,
} from './fechas';

/**
 * Utilidades puras para los filtros de fecha de compras (historial y reportes).
 * Todos los rangos son [desde, hasta) en ISO local para incluir el día final
 * completo cuando el filtro es un rango personalizado.
 */

export type FiltroFecha = 'todas' | 'hoy' | 'semana' | 'mes' | 'fecha' | 'rango';

export const FILTROS_FECHA: { id: FiltroFecha; etiqueta: string }[] = [
  { id: 'todas', etiqueta: 'Todas' },
  { id: 'hoy', etiqueta: 'Hoy' },
  { id: 'semana', etiqueta: 'Semana' },
  { id: 'mes', etiqueta: 'Mes' },
  { id: 'fecha', etiqueta: 'Fecha' },
  { id: 'rango', etiqueta: 'Rango' },
];

export interface RangoFecha {
  desde: string;
  hasta: string;
}

/** Da formato AAAA-MM-DD mientras se escriben solo dígitos. */
export function formatearFechaInput(texto: string): string {
  const digitos = texto.replace(/\D/g, '').slice(0, 8);
  if (digitos.length <= 4) return digitos;
  if (digitos.length <= 6) return `${digitos.slice(0, 4)}-${digitos.slice(4)}`;
  return `${digitos.slice(0, 4)}-${digitos.slice(4, 6)}-${digitos.slice(6)}`;
}

export function rangoFiltroFecha(
  filtro: FiltroFecha,
  opciones: { fecha?: string; desde?: string; hasta?: string; ahora?: Date } = {}
): RangoFecha | null {
  if (filtro === 'todas') return null;
  const ahora = opciones.ahora ?? new Date();
  switch (filtro) {
    case 'hoy':
      return { desde: inicioDiaISO(ahora), hasta: finDiaISO(ahora) };
    case 'semana':
      return { desde: inicioSemanaISO(ahora), hasta: finDiaISO(ahora) };
    case 'mes':
      return { desde: inicioMesISO(ahora), hasta: finDiaISO(ahora) };
    case 'fecha': {
      const dia = rangoDiaLocalDesdeTexto(opciones.fecha ?? '');
      return dia ? { desde: dia.desde, hasta: dia.hasta } : null;
    }
    case 'rango': {
      const rango = rangoPersonalizadoCapital(
        opciones.desde ?? '',
        opciones.hasta ?? ''
      );
      return rango ? { desde: rango[0], hasta: rango[1] } : null;
    }
  }
}

export function validarFechaFiltro(
  texto: string
): { ok: true; dia: string } | { ok: false; mensaje: string } {
  const fecha = rangoDiaLocalDesdeTexto(texto);
  if (!fecha) {
    return { ok: false, mensaje: 'Usa el formato AAAA-MM-DD con una fecha válida.' };
  }
  return { ok: true, dia: fecha.dia };
}

export function validarRangoFiltro(
  desdeTexto: string,
  hastaTexto: string
): { ok: true; desde: string; hasta: string } | { ok: false; mensaje: string } {
  const desde = rangoDiaLocalDesdeTexto(desdeTexto);
  const hasta = rangoDiaLocalDesdeTexto(hastaTexto);
  if (!desde || !hasta) {
    return {
      ok: false,
      mensaje: 'Usa el formato AAAA-MM-DD con fechas válidas en ambos campos.',
    };
  }
  if (new Date(desde.desde).getTime() > new Date(hasta.desde).getTime()) {
    return {
      ok: false,
      mensaje: 'La fecha final no puede ser anterior a la fecha inicial.',
    };
  }
  return { ok: true, desde: desde.dia, hasta: hasta.dia };
}

export function filtrarPorRangoFecha<T extends { fecha: string }>(
  items: readonly T[],
  rango: RangoFecha | null
): T[] {
  if (!rango) return [...items];
  const desde = new Date(rango.desde).getTime();
  const hasta = new Date(rango.hasta).getTime();
  if (!Number.isFinite(desde) || !Number.isFinite(hasta)) return [...items];
  return items.filter((item) => {
    const fecha = new Date(item.fecha).getTime();
    return Number.isFinite(fecha) && fecha >= desde && fecha < hasta;
  });
}

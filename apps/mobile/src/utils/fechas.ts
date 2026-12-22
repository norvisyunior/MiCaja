export function formatearDinero(
  monto: number,
  simbolo: string = '$'
): string {
  const formateado = monto.toLocaleString('es-CU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${simbolo}${formateado}`;
}

export function formatoFechaCorta(iso: string): string {
  return new Date(iso).toLocaleDateString('es-CU', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatoFechaLarga(iso: string): string {
  return new Date(iso).toLocaleDateString('es-CU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export function formatoHora(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-CU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatoFechaHora(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('es-CU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })} ${d.toLocaleTimeString('es-CU', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function inicioDiaISO(fecha = new Date()): string {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function finDiaISO(fecha = new Date()): string {
  const d = new Date(fecha);
  d.setDate(d.getDate() + 1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function inicioSemanaISO(fecha = new Date()): string {
  const d = new Date(fecha);
  d.setDate(d.getDate() - 6);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function inicioMesISO(fecha = new Date()): string {
  const d = new Date(fecha);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function inicioMesAnteriorISO(fecha = new Date()): string {
  const d = new Date(fecha);
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function finMesAnteriorISO(fecha = new Date()): string {
  const d = new Date(fecha);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function claveDiaLocal(fecha = new Date()): string {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Convierte un texto `AAAA-MM-DD` en el rango local [inicio, fin) de ese día.
 * Devuelve `null` si el texto no es una fecha válida.
 */
export function rangoDiaLocalDesdeTexto(
  texto: string
): { dia: string; desde: string; hasta: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto.trim());
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const inicio = new Date(anio, mes - 1, dia, 0, 0, 0, 0);
  if (
    inicio.getFullYear() !== anio ||
    inicio.getMonth() !== mes - 1 ||
    inicio.getDate() !== dia
  ) {
    return null;
  }
  const fin = new Date(anio, mes - 1, dia + 1, 0, 0, 0, 0);
  return {
    dia: `${anio}-${m[2]}-${m[3]}`,
    desde: inicio.toISOString(),
    hasta: fin.toISOString(),
  };
}

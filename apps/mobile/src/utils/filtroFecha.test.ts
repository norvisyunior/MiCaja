import { describe, expect, it } from 'vitest';
import {
  filtrarPorRangoFecha,
  formatearFechaInput,
  rangoFiltroFecha,
  validarFechaFiltro,
  validarRangoFiltro,
} from './filtroFecha';

function fechaLocal(anio: number, mes: number, dia: number, hora = 12, minuto = 0): string {
  return new Date(anio, mes - 1, dia, hora, minuto, 0, 0).toISOString();
}

describe('formatearFechaInput', () => {
  it('inserta guiones mientras se escriben dígitos', () => {
    expect(formatearFechaInput('2026')).toBe('2026');
    expect(formatearFechaInput('202612')).toBe('2026-12');
    expect(formatearFechaInput('20261222')).toBe('2026-12-22');
    expect(formatearFechaInput('2026-12-22')).toBe('2026-12-22');
  });

  it('descarta caracteres no numéricos y limita a ocho dígitos', () => {
    expect(formatearFechaInput('abc2026/12/22xyz')).toBe('2026-12-22');
    expect(formatearFechaInput('202612229999')).toBe('2026-12-22');
    expect(formatearFechaInput('')).toBe('');
  });
});

describe('rangoFiltroFecha', () => {
  const ahora = new Date(2026, 11, 22, 15, 30, 0, 0); // 22 dic 2026, hora local

  it('devuelve null para Todas', () => {
    expect(rangoFiltroFecha('todas', { ahora })).toBeNull();
  });

  it('Hoy cubre el día local completo', () => {
    const rango = rangoFiltroFecha('hoy', { ahora })!;
    expect(new Date(rango.desde).getTime()).toBe(new Date(2026, 11, 22, 0, 0, 0, 0).getTime());
    expect(new Date(rango.hasta).getTime()).toBe(
      new Date(2026, 11, 23, 0, 0, 0, 0).getTime()
    );
  });

  it('Semana abarca los últimos siete días incluido hoy', () => {
    const rango = rangoFiltroFecha('semana', { ahora })!;
    expect(new Date(rango.desde).getTime()).toBe(new Date(2026, 11, 16, 0, 0, 0, 0).getTime());
    expect(new Date(rango.hasta).getTime()).toBe(
      new Date(2026, 11, 23, 0, 0, 0, 0).getTime()
    );
  });

  it('Mes abarca desde el día 1 hasta el final del día actual', () => {
    const rango = rangoFiltroFecha('mes', { ahora })!;
    expect(new Date(rango.desde).getTime()).toBe(new Date(2026, 11, 1, 0, 0, 0, 0).getTime());
    expect(new Date(rango.hasta).getTime()).toBe(
      new Date(2026, 11, 23, 0, 0, 0, 0).getTime()
    );
  });

  it('Fecha acepta un día válido y rechaza textos inválidos', () => {
    const rango = rangoFiltroFecha('fecha', { ahora, fecha: '2026-03-05' })!;
    expect(new Date(rango.desde).getTime()).toBe(new Date(2026, 2, 5, 0, 0, 0, 0).getTime());
    expect(new Date(rango.hasta).getTime()).toBe(new Date(2026, 2, 6, 0, 0, 0, 0).getTime());
    expect(rangoFiltroFecha('fecha', { ahora, fecha: '2026-02-30' })).toBeNull();
    expect(rangoFiltroFecha('fecha', { ahora, fecha: '' })).toBeNull();
  });

  it('Rango incluye el día final completo', () => {
    const rango = rangoFiltroFecha('rango', {
      ahora,
      desde: '2026-12-01',
      hasta: '2026-12-22',
    })!;
    expect(new Date(rango.desde).getTime()).toBe(new Date(2026, 11, 1, 0, 0, 0, 0).getTime());
    expect(new Date(rango.hasta).getTime()).toBe(
      new Date(2026, 11, 23, 0, 0, 0, 0).getTime()
    );
  });

  it('Rango devuelve null cuando las fechas son inválidas o están invertidas', () => {
    expect(
      rangoFiltroFecha('rango', { ahora, desde: '2026-12-10', hasta: '2026-12-01' })
    ).toBeNull();
    expect(
      rangoFiltroFecha('rango', { ahora, desde: '2026-12-01', hasta: '2026-13-01' })
    ).toBeNull();
  });
});

describe('validarFechaFiltro y validarRangoFiltro', () => {
  it('acepta fechas reales con formato AAAA-MM-DD', () => {
    expect(validarFechaFiltro('2026-12-22')).toEqual({ ok: true, dia: '2026-12-22' });
    expect(validarFechaFiltro('2026-02-29').ok).toBe(false);
    expect(validarFechaFiltro('22-12-2026').ok).toBe(false);
    expect(validarFechaFiltro('').ok).toBe(false);
  });

  it('valida rango inclusivo y permite el mismo día', () => {
    expect(validarRangoFiltro('2026-12-01', '2026-12-22')).toEqual({
      ok: true,
      desde: '2026-12-01',
      hasta: '2026-12-22',
    });
    expect(validarRangoFiltro('2026-12-22', '2026-12-22').ok).toBe(true);
  });

  it('rechaza rangos invertidos o con fechas inválidas', () => {
    expect(validarRangoFiltro('2026-12-22', '2026-12-01')).toEqual({
      ok: false,
      mensaje: 'La fecha final no puede ser anterior a la fecha inicial.',
    });
    expect(validarRangoFiltro('2026-12-01', '2026-02-30').ok).toBe(false);
    expect(validarRangoFiltro('', '2026-12-01').ok).toBe(false);
  });
});

describe('filtrarPorRangoFecha', () => {
  const items = [
    { id: 'antes', fecha: fechaLocal(2026, 11, 30) },
    { id: 'inicio', fecha: fechaLocal(2026, 12, 1, 0, 0) },
    { id: 'medio', fecha: fechaLocal(2026, 12, 10) },
    { id: 'fin', fecha: fechaLocal(2026, 12, 22, 23, 59) },
    { id: 'despues', fecha: fechaLocal(2026, 12, 23, 0, 0) },
  ];

  it('sin rango devuelve todos los elementos', () => {
    expect(filtrarPorRangoFecha(items, null).map((item) => item.id)).toEqual(
      items.map((item) => item.id)
    );
  });

  it('incluye el inicio y todo el día final, excluyendo el día siguiente', () => {
    const rango = rangoFiltroFecha('rango', {
      desde: '2026-12-01',
      hasta: '2026-12-22',
    })!;
    expect(filtrarPorRangoFecha(items, rango).map((item) => item.id)).toEqual([
      'inicio',
      'medio',
      'fin',
    ]);
  });

  it('ignora fechas inválidas y devuelve una copia', () => {
    const copia = filtrarPorRangoFecha(items, null);
    expect(copia).not.toBe(items);
    const rango = { desde: 'fecha-mala', hasta: 'otra-mala' };
    expect(filtrarPorRangoFecha(items, rango)).toHaveLength(items.length);
    const conInvalida = [...items, { id: 'mala', fecha: 'no-es-fecha' }];
    const filtrado = filtrarPorRangoFecha(
      conInvalida,
      rangoFiltroFecha('hoy', { ahora: new Date(2026, 11, 22, 12, 0) })!
    );
    expect(filtrado.map((item) => item.id)).toEqual(['fin']);
  });
});

import { describe, expect, it } from 'vitest';
import {
  fechaATexto,
  nombreMovimiento,
  ordenarInventario,
  rangoPeriodoCapital,
  rangoPersonalizadoCapital,
  textoAFecha,
} from './capital';

const AHORA = new Date(2026, 2, 15, 12, 0, 0); // 15 de marzo de 2026, mediodía local.

function isoLocal(anio: number, mes: number, dia: number, hora = 0): string {
  return new Date(anio, mes - 1, dia, hora).toISOString();
}

describe('rangoPeriodoCapital', () => {
  it('Hoy abarca desde el inicio del día hasta el inicio del siguiente', () => {
    expect(rangoPeriodoCapital('hoy', AHORA)).toEqual([
      isoLocal(2026, 3, 15),
      isoLocal(2026, 3, 16),
    ]);
  });

  it('Últimos 7 días incluye hoy y los seis días previos', () => {
    expect(rangoPeriodoCapital('semana', AHORA)).toEqual([
      isoLocal(2026, 3, 9),
      isoLocal(2026, 3, 16),
    ]);
  });

  it('Este mes cubre desde el día 1 hasta mañana', () => {
    expect(rangoPeriodoCapital('mes', AHORA)).toEqual([
      isoLocal(2026, 3, 1),
      isoLocal(2026, 3, 16),
    ]);
  });

  it('Mes anterior cubre todo el mes anterior', () => {
    expect(rangoPeriodoCapital('mesAnterior', AHORA)).toEqual([
      isoLocal(2026, 2, 1),
      isoLocal(2026, 3, 1),
    ]);
  });

  it('Mes anterior maneja el cambio de año', () => {
    const enero = new Date(2026, 0, 20, 9, 0, 0);
    expect(rangoPeriodoCapital('mesAnterior', enero)).toEqual([
      isoLocal(2025, 12, 1),
      isoLocal(2026, 1, 1),
    ]);
  });
});

describe('fechas de filtro personalizado', () => {
  it('convierte ida y vuelta una fecha válida', () => {
    const iso = textoAFecha('2026-03-05');
    expect(iso).not.toBeNull();
    expect(fechaATexto(iso as string)).toBe('2026-03-05');
  });

  it('rechaza fechas inexistentes y formatos incorrectos', () => {
    expect(textoAFecha('2026-02-31')).toBeNull();
    expect(textoAFecha('2026-13-01')).toBeNull();
    expect(textoAFecha('05/03/2026')).toBeNull();
    expect(textoAFecha('')).toBeNull();
  });
});

describe('rangoPersonalizadoCapital', () => {
  it('devuelve el día completo cuando desde y hasta son el mismo día', () => {
    expect(rangoPersonalizadoCapital('2026-03-05', '2026-03-05')).toEqual([
      isoLocal(2026, 3, 5),
      isoLocal(2026, 3, 6),
    ]);
  });

  it('incluye completo el día final del rango', () => {
    expect(rangoPersonalizadoCapital('2026-03-05', '2026-03-07')).toEqual([
      isoLocal(2026, 3, 5),
      isoLocal(2026, 3, 8),
    ]);
  });

  it('rechaza el orden invertido y las fechas inválidas', () => {
    expect(rangoPersonalizadoCapital('2026-03-07', '2026-03-05')).toBeNull();
    expect(rangoPersonalizadoCapital('2026-02-31', '2026-03-05')).toBeNull();
    expect(rangoPersonalizadoCapital('', '')).toBeNull();
  });

  it('tolera espacios alrededor de las fechas', () => {
    expect(rangoPersonalizadoCapital(' 2026-03-05 ', ' 2026-03-05 ')).toEqual([
      isoLocal(2026, 3, 5),
      isoLocal(2026, 3, 6),
    ]);
  });
});

describe('nombreMovimiento', () => {
  it('etiqueta los tipos de capital', () => {
    expect(nombreMovimiento('entrada')).toBe('Inyección de efectivo');
    expect(nombreMovimiento('retiro')).toBe('Extracción de efectivo');
    expect(nombreMovimiento('otra_salida')).toBe('Otra salida de efectivo');
    expect(nombreMovimiento('gasto')).toBe('Gasto operativo');
    expect(nombreMovimiento('compra')).toBe('Compra de mercancía');
  });
});

describe('ordenarInventario', () => {
  const productos = [
    { nombre: 'A', valorVenta: 100, cantidad: 2 },
    { nombre: 'B', valorVenta: 300, cantidad: 10 },
    { nombre: 'C', valorVenta: 50, cantidad: 5 },
  ];

  it('ordena por mayor y menor valor comercial sin mutar el original', () => {
    const copia = [...productos];
    expect(ordenarInventario(productos, 'mayorValor').map((p) => p.nombre)).toEqual([
      'B',
      'A',
      'C',
    ]);
    expect(ordenarInventario(productos, 'menorValor').map((p) => p.nombre)).toEqual([
      'C',
      'A',
      'B',
    ]);
    expect(productos).toEqual(copia);
  });

  it('ordena por mayor y menor cantidad', () => {
    expect(ordenarInventario(productos, 'mayorCantidad').map((p) => p.nombre)).toEqual([
      'B',
      'C',
      'A',
    ]);
    expect(ordenarInventario(productos, 'menorCantidad').map((p) => p.nombre)).toEqual([
      'A',
      'C',
      'B',
    ]);
  });
});

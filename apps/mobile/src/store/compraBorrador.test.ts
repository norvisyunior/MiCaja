import { beforeEach, describe, expect, it } from 'vitest';
import type { Producto } from '../types';
import { useCompraBorrador } from './compraBorrador';

function crearProducto(overrides: Partial<Producto> = {}): Producto {
  return {
    id: 1,
    categoriaId: null,
    nombre: 'Bolsa de pan',
    precio: 20,
    costo: 15,
    emoji: '🍞',
    color: '#3B2AC4',
    orden: 0,
    activo: true,
    stock: 1,
    stockMinimo: 0,
    ...overrides,
  };
}

describe('useCompraBorrador.fijarCantidad', () => {
  beforeEach(() => {
    useCompraBorrador.setState({ lineas: [] });
  });

  it('agrega un producto con la cantidad indicada directamente', () => {
    useCompraBorrador.getState().fijarCantidad(crearProducto(), 50);

    const lineas = useCompraBorrador.getState().lineas;
    expect(lineas).toHaveLength(1);
    expect(lineas[0].cantidad).toBe(50);
    expect(lineas[0].costo).toBe('15');
  });

  it('actualiza la cantidad de un producto existente sin duplicarlo', () => {
    const producto = crearProducto();
    useCompraBorrador.getState().fijarCantidad(producto, 3);
    useCompraBorrador.getState().fijarCantidad(producto, 50);

    const lineas = useCompraBorrador.getState().lineas;
    expect(lineas).toHaveLength(1);
    expect(lineas[0].cantidad).toBe(50);
  });

  it('ignora cantidades inválidas o fuera del máximo permitido', () => {
    const producto = crearProducto();
    useCompraBorrador.getState().fijarCantidad(producto, 0);
    useCompraBorrador.getState().fijarCantidad(producto, 1_000_001);
    useCompraBorrador.getState().fijarCantidad(producto, 2.5);

    expect(useCompraBorrador.getState().lineas).toHaveLength(0);
  });
});

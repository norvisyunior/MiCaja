import { describe, expect, it } from 'vitest';
import { esStockBajo, estadoStockProducto } from './stock';

describe('estadoStockProducto', () => {
  it('marca como agotado cuando no queda stock', () => {
    expect(estadoStockProducto({ stock: 0, stockMinimo: 5 })).toBe('agotado');
  });

  it('marca como stock bajo cuando está en el mínimo o por debajo', () => {
    expect(estadoStockProducto({ stock: 5, stockMinimo: 5 })).toBe('bajo');
    expect(estadoStockProducto({ stock: 2, stockMinimo: 5 })).toBe('bajo');
    expect(esStockBajo({ stock: 3, stockMinimo: 5 })).toBe(true);
  });

  it('marca como normal cuando supera el mínimo', () => {
    expect(estadoStockProducto({ stock: 6, stockMinimo: 5 })).toBe('normal');
    expect(esStockBajo({ stock: 6, stockMinimo: 5 })).toBe(false);
  });
});

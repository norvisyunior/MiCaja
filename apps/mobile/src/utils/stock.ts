import type { Producto } from '../types';

export type EstadoStockProducto = 'agotado' | 'bajo' | 'normal';

export function estadoStockProducto(
  producto: Pick<Producto, 'stock' | 'stockMinimo'>
): EstadoStockProducto {
  if (producto.stock <= 0) return 'agotado';
  if (producto.stock <= producto.stockMinimo) return 'bajo';
  return 'normal';
}

export function esStockBajo(
  producto: Pick<Producto, 'stock' | 'stockMinimo'>
): boolean {
  return estadoStockProducto(producto) !== 'normal';
}

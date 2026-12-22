import { create } from 'zustand';
import type { Producto } from '../types';
import { redondearCompra, subtotalLineaCompra } from '../utils/compra';

export interface LineaCompraBorrador {
  productoId: number;
  nombre: string;
  emoji: string;
  stock: number;
  costoActual: number | null;
  cantidad: number;
  costo: string;
}

interface EstadoCompraBorrador {
  lineas: LineaCompraBorrador[];
  iniciar: () => void;
  agregar: (producto: Producto) => void;
  quitar: (productoId: number) => void;
  aumentar: (productoId: number) => void;
  disminuir: (productoId: number) => void;
  setCosto: (productoId: number, costo: string) => void;
  limpiar: () => void;
}

function costoInicial(producto: Producto): string {
  return producto.costo !== null && Number.isFinite(producto.costo) && producto.costo > 0
    ? String(producto.costo)
    : '';
}

export const useCompraBorrador = create<EstadoCompraBorrador>((set) => ({
  lineas: [],
  iniciar: () => set({ lineas: [] }),
  agregar: (producto) =>
    set((estado) => {
      const existente = estado.lineas.find((l) => l.productoId === producto.id);
      if (existente) {
        return {
          lineas: estado.lineas.map((l) =>
            l.productoId === producto.id ? { ...l, cantidad: l.cantidad + 1 } : l
          ),
        };
      }
      return {
        lineas: [
          ...estado.lineas,
          {
            productoId: producto.id,
            nombre: producto.nombre,
            emoji: producto.emoji,
            stock: producto.stock,
            costoActual: producto.costo,
            cantidad: 1,
            costo: costoInicial(producto),
          },
        ],
      };
    }),
  quitar: (productoId) =>
    set((estado) => ({ lineas: estado.lineas.filter((l) => l.productoId !== productoId) })),
  aumentar: (productoId) =>
    set((estado) => ({
      lineas: estado.lineas.map((l) =>
        l.productoId === productoId ? { ...l, cantidad: l.cantidad + 1 } : l
      ),
    })),
  disminuir: (productoId) =>
    set((estado) => ({
      lineas: estado.lineas.map((l) =>
        l.productoId === productoId && l.cantidad > 1 ? { ...l, cantidad: l.cantidad - 1 } : l
      ),
    })),
  setCosto: (productoId, costo) =>
    set((estado) => ({
      lineas: estado.lineas.map((l) => (l.productoId === productoId ? { ...l, costo } : l)),
    })),
  limpiar: () => set({ lineas: [] }),
}));

export function totalBorrador(lineas: LineaCompraBorrador[]): number {
  return redondearCompra(
    lineas.reduce((suma, linea) => suma + (subtotalLineaCompra(linea.cantidad, linea.costo) ?? 0), 0)
  );
}

export function cantidadTotalBorrador(lineas: LineaCompraBorrador[]): number {
  return lineas.reduce((suma, linea) => suma + linea.cantidad, 0);
}

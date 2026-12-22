import { create } from 'zustand';
import type { Producto } from '../types';
import { MAX_CANTIDAD_COMPRA, redondearCompra, subtotalLineaCompra } from '../utils/compra';

export interface LineaCompraBorrador {
  productoId: number;
  nombre: string;
  emoji: string;
  stock: number;
  costoActual: number | null;
  cantidad: number;
  costo: string;
}

export interface ProveedorCompraBorrador {
  id: number;
  nombre: string;
}

interface EstadoCompraBorrador {
  lineas: LineaCompraBorrador[];
  /** Proveedor elegido para la compra; `null` representa la opción "Otro". */
  proveedor: ProveedorCompraBorrador | null;
  iniciar: () => void;
  elegirProveedor: (proveedor: ProveedorCompraBorrador | null) => void;
  fijarCantidad: (producto: Producto, cantidad: number) => void;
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
  proveedor: null,
  iniciar: () => set({ lineas: [], proveedor: null }),
  elegirProveedor: (proveedor) => set({ proveedor }),
  fijarCantidad: (producto, cantidad) => {
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD_COMPRA) {
      return;
    }
    set((estado) => {
      const existente = estado.lineas.find((l) => l.productoId === producto.id);
      if (existente) {
        return {
          lineas: estado.lineas.map((l) =>
            l.productoId === producto.id ? { ...l, cantidad } : l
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
            cantidad,
            costo: costoInicial(producto),
          },
        ],
      };
    });
  },
  quitar: (productoId) =>
    set((estado) => ({ lineas: estado.lineas.filter((l) => l.productoId !== productoId) })),
  aumentar: (productoId) =>
    set((estado) => ({
      lineas: estado.lineas.map((l) =>
        l.productoId === productoId
          ? { ...l, cantidad: Math.min(MAX_CANTIDAD_COMPRA, l.cantidad + 1) }
          : l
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
  limpiar: () => set({ lineas: [], proveedor: null }),
}));

export function totalBorrador(lineas: LineaCompraBorrador[]): number {
  return redondearCompra(
    lineas.reduce((suma, linea) => suma + (subtotalLineaCompra(linea.cantidad, linea.costo) ?? 0), 0)
  );
}

export function cantidadTotalBorrador(lineas: LineaCompraBorrador[]): number {
  return lineas.reduce((suma, linea) => suma + linea.cantidad, 0);
}

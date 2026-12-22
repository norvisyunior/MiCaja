import type { FormaPagoCompra } from '../types';

export const MAX_MOTIVO_COMPRA = 200;
export const MAX_CANTIDAD_COMPRA = 1_000_000;

export const ETIQUETAS_FORMA_PAGO_COMPRA: Record<FormaPagoCompra, string> = {
  efectivo: 'Efectivo',
  digital: 'Transferencia',
};

export const redondearCompra = (valor: number): number => Math.round(valor * 100) / 100;

export function parsearCantidadCompra(valor: string | number): number | null {
  const limpio = String(valor).trim();
  if (!/^\d+$/.test(limpio)) return null;
  const numero = Number(limpio);
  return Number.isSafeInteger(numero) && numero > 0 && numero <= MAX_CANTIDAD_COMPRA
    ? numero
    : null;
}

export function parsearCostoCompra(valor: string | number): number | null {
  const limpio = String(valor).trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(limpio)) return null;
  const numero = redondearCompra(Number(limpio));
  return Number.isFinite(numero) && numero > 0 ? numero : null;
}

export function subtotalLineaCompra(
  cantidad: string | number,
  costoTexto: string
): number | null {
  const cantidadValida = parsearCantidadCompra(cantidad);
  const costo = parsearCostoCompra(costoTexto);
  if (cantidadValida === null || costo === null) return null;
  const subtotal = redondearCompra(cantidadValida * costo);
  return Number.isFinite(subtotal) && subtotal > 0 ? subtotal : null;
}

export function mensajeErrorCompra(codigo: string): { titulo: string; mensaje: string } {
  switch (codigo) {
    case 'SALDO_INSUFICIENTE':
      return {
        titulo: 'Saldo insuficiente',
        mensaje: 'No hay saldo suficiente para pagar esta compra.',
      };
    case 'NO_AUTORIZADO':
      return {
        titulo: 'Acción no autorizada',
        mensaje: 'Solo un administrador activo puede registrar o anular compras.',
      };
    case 'PRODUCTO_DUPLICADO':
      return {
        titulo: 'Producto duplicado',
        mensaje: 'Cada producto debe aparecer una sola vez en la compra.',
      };
    case 'PRODUCTO_INVALIDO':
      return {
        titulo: 'Producto no disponible',
        mensaje: 'Uno de los productos ya no está disponible en el catálogo.',
      };
    case 'IDENTIDAD_INCOMPLETA':
      return {
        titulo: 'Sincronización pendiente',
        mensaje:
          'El producto aún no tiene identificador de servidor. Sincroniza e inténtalo de nuevo.',
      };
    case 'STOCK_INSUFICIENTE':
      return {
        titulo: 'Stock insuficiente',
        mensaje:
          'No hay stock suficiente para anular esta compra. Revisa las ventas registradas después de la compra.',
      };
    case 'COMPRA_NO_ENCONTRADA':
      return {
        titulo: 'Compra no encontrada',
        mensaje: 'La compra ya fue anulada o eliminada.',
      };
    case 'MOTIVO_INVALIDO':
      return {
        titulo: 'Motivo demasiado largo',
        mensaje: 'El motivo no puede superar los 200 caracteres.',
      };
    case 'FECHA_INVALIDA':
      return {
        titulo: 'Fecha inválida',
        mensaje: 'La fecha de la compra no es válida.',
      };
    case 'FORMA_PAGO_INVALIDA':
      return {
        titulo: 'Forma de pago inválida',
        mensaje: 'La forma de pago debe ser efectivo o transferencia.',
      };
    case 'SIN_ITEMS':
      return {
        titulo: 'Compra vacía',
        mensaje: 'Agrega al menos un producto a la compra.',
      };
    case 'DEMASIADOS_ITEMS':
      return {
        titulo: 'Demasiados productos',
        mensaje: 'Una compra admite como máximo 200 productos.',
      };
    case 'CANTIDAD_INVALIDA':
      return {
        titulo: 'Cantidad inválida',
        mensaje: 'Cada producto debe tener una cantidad entera mayor que cero.',
      };
    case 'COSTO_INVALIDO':
      return {
        titulo: 'Costo inválido',
        mensaje: 'El costo unitario debe ser mayor que cero.',
      };
    case 'SUBTOTAL_INVALIDO':
      return {
        titulo: 'Subtotal inválido',
        mensaje: 'El subtotal de cada producto debe ser mayor que cero.',
      };
    case 'MONTO_INVALIDO':
      return {
        titulo: 'Monto inválido',
        mensaje: 'El total de la compra es inválido.',
      };
    default:
      return {
        titulo: 'Error',
        mensaje: 'No se pudo completar la operación.',
      };
  }
}

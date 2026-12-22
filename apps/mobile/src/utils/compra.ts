import type { FormaPagoCompra } from '../types';

export const MAX_MOTIVO_COMPRA = 200;
export const MAX_CANTIDAD_COMPRA = 1_000_000;
export const MAX_MONTO_COMPRA = 100_000_000_000;
export const TOLERANCIA_MONTO_COMPRA = 0.01;

export const ETIQUETAS_FORMA_PAGO_COMPRA: Record<FormaPagoCompra, string> = {
  efectivo: 'Efectivo',
  digital: 'Transferencia',
  mixto: 'Mixto',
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

export function parsearMontoCompra(valor: string | number): number | null {
  const limpio = String(valor).trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d*)?$/.test(limpio)) return null;
  const numero = redondearCompra(Number(limpio));
  return Number.isFinite(numero) && numero >= 0 && numero <= MAX_MONTO_COMPRA
    ? numero
    : null;
}

/** Mantiene solo dígitos y hasta dos decimales mientras se escribe un monto. */
export function formatearMontoCompraInput(texto: string): string {
  const limpio = texto.replace(',', '.').replace(/[^\d.]/g, '');
  const [entero = '', ...resto] = limpio.split('.');
  const enteroLimpio = entero.replace(/^0+(?=\d)/, '').slice(0, 11);
  if (resto.length === 0) return enteroLimpio;
  return `${enteroLimpio || '0'}.${resto.join('').slice(0, 2)}`;
}

export interface DesglosePagoCompra {
  efectivo: number;
  digital: number;
}

/**
 * Normaliza cuánto se paga en efectivo y cuánto por transferencia. En los
 * métodos simples se derivan del total; en mixto ambos deben ser positivos y
 * sumar el total (tolerancia de un centavo).
 */
export function desglosePagoCompra(
  formaPago: FormaPagoCompra,
  total: number,
  montoEfectivo?: number | null,
  montoDigital?: number | null
): DesglosePagoCompra | null {
  if (!Number.isFinite(total) || total <= 0 || total > MAX_MONTO_COMPRA) return null;
  const totalRedondeado = redondearCompra(total);

  if (formaPago === 'efectivo') {
    return { efectivo: totalRedondeado, digital: 0 };
  }
  if (formaPago === 'digital') {
    return { efectivo: 0, digital: totalRedondeado };
  }
  if (formaPago !== 'mixto') return null;
  if (
    typeof montoEfectivo !== 'number' ||
    typeof montoDigital !== 'number' ||
    !Number.isFinite(montoEfectivo) ||
    !Number.isFinite(montoDigital) ||
    montoEfectivo > MAX_MONTO_COMPRA ||
    montoDigital > MAX_MONTO_COMPRA
  ) {
    return null;
  }

  const efectivo = redondearCompra(montoEfectivo);
  const digital = redondearCompra(montoDigital);
  if (efectivo <= 0 || digital <= 0) return null;
  if (
    Math.abs(efectivo + digital - totalRedondeado) >
    TOLERANCIA_MONTO_COMPRA + 1e-9
  ) {
    return null;
  }
  return { efectivo, digital };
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
        mensaje: 'La forma de pago debe ser efectivo, transferencia o mixta.',
      };
    case 'MONTO_PAGO_INVALIDO':
      return {
        titulo: 'Monto de pago inválido',
        mensaje:
          'En el pago mixto, el efectivo y la transferencia deben ser mayores que cero y sumar el total de la compra.',
      };
    case 'PROVEEDOR_INVALIDO':
      return {
        titulo: 'Proveedor inválido',
        mensaje: 'El proveedor seleccionado no es válido. Elige otro o la opción Otro.',
      };
    case 'PROVEEDOR_NO_ENCONTRADO':
      return {
        titulo: 'Proveedor no encontrado',
        mensaje:
          'El proveedor seleccionado ya no existe. Vuelve al detalle y elige otro o la opción Otro.',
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

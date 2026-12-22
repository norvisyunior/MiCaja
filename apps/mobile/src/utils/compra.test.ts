import { describe, expect, it } from 'vitest';
import {
  desglosePagoCompra,
  ETIQUETAS_FORMA_PAGO_COMPRA,
  formatearMontoCompraInput,
  mensajeErrorCompra,
  parsearCantidadCompra,
  parsearCostoCompra,
  parsearMontoCompra,
  redondearCompra,
  subtotalLineaCompra,
} from './compra';

describe('parsearCantidadCompra', () => {
  it('acepta enteros positivos', () => {
    expect(parsearCantidadCompra('1')).toBe(1);
    expect(parsearCantidadCompra(12)).toBe(12);
    expect(parsearCantidadCompra(' 7 ')).toBe(7);
  });

  it('rechaza cero, negativos, decimales y texto', () => {
    expect(parsearCantidadCompra('0')).toBeNull();
    expect(parsearCantidadCompra('-3')).toBeNull();
    expect(parsearCantidadCompra('2.5')).toBeNull();
    expect(parsearCantidadCompra('abc')).toBeNull();
    expect(parsearCantidadCompra('')).toBeNull();
  });

  it('acepta hasta el máximo permitido por producto', () => {
    expect(parsearCantidadCompra(1_000_000)).toBe(1_000_000);
    expect(parsearCantidadCompra('1000001')).toBeNull();
  });
});

describe('parsearCostoCompra', () => {
  it('acepta costos positivos con punto o coma decimal', () => {
    expect(parsearCostoCompra('10')).toBe(10);
    expect(parsearCostoCompra('10.55')).toBe(10.55);
    expect(parsearCostoCompra('10,5')).toBe(10.5);
    expect(parsearCostoCompra(' 1 000 ')).toBe(1000);
  });

  it('redondea a dos decimales y rechaza valores inválidos', () => {
    expect(parsearCostoCompra('3.456')).toBe(3.46);
    expect(parsearCostoCompra('0')).toBeNull();
    expect(parsearCostoCompra('-1')).toBeNull();
    expect(parsearCostoCompra('1.2.3')).toBeNull();
    expect(parsearCostoCompra('')).toBeNull();
  });
});

describe('subtotalLineaCompra', () => {
  it('calcula el subtotal redondeado', () => {
    expect(subtotalLineaCompra(3, '1.15')).toBe(3.45);
    expect(subtotalLineaCompra(2, '10,5')).toBe(21);
  });

  it('devuelve null si la cantidad o el costo son inválidos', () => {
    expect(subtotalLineaCompra(0, '5')).toBeNull();
    expect(subtotalLineaCompra(2, '')).toBeNull();
    expect(subtotalLineaCompra(2, '0')).toBeNull();
  });
});

describe('redondearCompra', () => {
  it('redondea a dos decimales', () => {
    expect(redondearCompra(0.1 + 0.2)).toBe(0.3);
    expect(redondearCompra(1.006)).toBe(1.01);
    expect(redondearCompra(1.004)).toBe(1);
  });
});

describe('mensajeErrorCompra', () => {
  it('traduce los códigos conocidos del backend', () => {
    expect(mensajeErrorCompra('SALDO_INSUFICIENTE').titulo).toBe('Saldo insuficiente');
    expect(mensajeErrorCompra('NO_AUTORIZADO').titulo).toBe('Acción no autorizada');
    expect(mensajeErrorCompra('PRODUCTO_INVALIDO').titulo).toBe('Producto no disponible');
    expect(mensajeErrorCompra('SIN_ITEMS').titulo).toBe('Compra vacía');
  });

  it('usa un mensaje genérico para códigos desconocidos', () => {
    expect(mensajeErrorCompra('OTRO').titulo).toBe('Error');
  });
});

describe('ETIQUETAS_FORMA_PAGO_COMPRA', () => {
  it('etiqueta los métodos soportados', () => {
    expect(ETIQUETAS_FORMA_PAGO_COMPRA.efectivo).toBe('Efectivo');
    expect(ETIQUETAS_FORMA_PAGO_COMPRA.digital).toBe('Transferencia');
    expect(ETIQUETAS_FORMA_PAGO_COMPRA.mixto).toBe('Mixto');
  });
});

describe('parsearMontoCompra', () => {
  it('acepta montos no negativos con punto o coma decimal', () => {
    expect(parsearMontoCompra('0')).toBe(0);
    expect(parsearMontoCompra('150')).toBe(150);
    expect(parsearMontoCompra('150.5')).toBe(150.5);
    expect(parsearMontoCompra('150,25')).toBe(150.25);
    expect(parsearMontoCompra('25.')).toBe(25);
    expect(parsearMontoCompra('1 000')).toBe(1000);
  });

  it('rechaza negativos, texto y valores fuera del máximo', () => {
    expect(parsearMontoCompra('-1')).toBeNull();
    expect(parsearMontoCompra('abc')).toBeNull();
    expect(parsearMontoCompra('')).toBeNull();
    expect(parsearMontoCompra('1.2.3')).toBeNull();
    expect(parsearMontoCompra(100_000_000_001)).toBeNull();
  });
});

describe('formatearMontoCompraInput', () => {
  it('deja solo dígitos y hasta dos decimales mientras se escribe', () => {
    expect(formatearMontoCompraInput('123')).toBe('123');
    expect(formatearMontoCompraInput('123,45')).toBe('123.45');
    expect(formatearMontoCompraInput('123.456')).toBe('123.45');
    expect(formatearMontoCompraInput('0012')).toBe('12');
    expect(formatearMontoCompraInput('.5')).toBe('0.5');
    expect(formatearMontoCompraInput('abc')).toBe('');
    expect(formatearMontoCompraInput('12.')).toBe('12.');
  });
});

describe('desglosePagoCompra', () => {
  it('deriva los montos en métodos simples', () => {
    expect(desglosePagoCompra('efectivo', 250)).toEqual({ efectivo: 250, digital: 0 });
    expect(desglosePagoCompra('digital', 250)).toEqual({ efectivo: 0, digital: 250 });
  });

  it('acepta un pago mixto con partes positivas que suman el total', () => {
    expect(desglosePagoCompra('mixto', 100, 40, 60)).toEqual({
      efectivo: 40,
      digital: 60,
    });
    expect(desglosePagoCompra('mixto', 100, 33.33, 66.67)).toEqual({
      efectivo: 33.33,
      digital: 66.67,
    });
  });

  it('tolera hasta un centavo de diferencia en la suma', () => {
    expect(desglosePagoCompra('mixto', 100, 40, 60.01)).toEqual({
      efectivo: 40,
      digital: 60.01,
    });
  });

  it('rechaza mixtos incompletos, en cero o que no suman el total', () => {
    expect(desglosePagoCompra('mixto', 100, 40, 59)).toBeNull();
    expect(desglosePagoCompra('mixto', 100, 0, 100)).toBeNull();
    expect(desglosePagoCompra('mixto', 100, 100, 0)).toBeNull();
    expect(desglosePagoCompra('mixto', 100, -10, 110)).toBeNull();
    expect(desglosePagoCompra('mixto', 100)).toBeNull();
    expect(desglosePagoCompra('mixto', 0, 0, 0)).toBeNull();
  });

  it('rechaza totales inválidos y formas de pago desconocidas', () => {
    expect(desglosePagoCompra('efectivo', 0)).toBeNull();
    expect(desglosePagoCompra('efectivo', -5)).toBeNull();
    expect(desglosePagoCompra('efectivo', Number.NaN)).toBeNull();
    expect(desglosePagoCompra('otra' as never, 100)).toBeNull();
  });
});

describe('mensajeErrorCompra (pago mixto y proveedor)', () => {
  it('explica los errores de monto mixto y proveedor', () => {
    expect(mensajeErrorCompra('MONTO_PAGO_INVALIDO').titulo).toBe(
      'Monto de pago inválido'
    );
    expect(mensajeErrorCompra('FORMA_PAGO_INVALIDA').mensaje).toContain('mixta');
    expect(mensajeErrorCompra('PROVEEDOR_INVALIDO').titulo).toBe('Proveedor inválido');
    expect(mensajeErrorCompra('PROVEEDOR_NO_ENCONTRADO').titulo).toBe(
      'Proveedor no encontrado'
    );
  });
});

import { describe, expect, it } from 'vitest';
import {
  ETIQUETAS_FORMA_PAGO_COMPRA,
  mensajeErrorCompra,
  parsearCantidadCompra,
  parsearCostoCompra,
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
  });
});

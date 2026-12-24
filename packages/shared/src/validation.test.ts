import { describe, expect, it } from 'vitest';
import {
  compraInputSchema,
  FORMAS_PAGO_COMPRA,
  usuarioDisponibleQuerySchema,
} from './validation';

const UUID = '11111111-1111-4111-8111-111111111111';

function compraValida(overrides: Record<string, unknown> = {}) {
  return {
    id: UUID,
    usuarioId: '22222222-2222-4222-8222-222222222222',
    fecha: '2026-12-22T10:00:00.000Z',
    formaPago: 'efectivo',
    total: 100,
    items: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        productoId: '44444444-4444-4444-8444-444444444444',
        nombre: 'Refresco',
        cantidad: 10,
        costoUnitario: 10,
        subtotal: 100,
      },
    ],
    ...overrides,
  };
}

describe('FORMAS_PAGO_COMPRA', () => {
  it('incluye efectivo, transferencia y mixto', () => {
    expect([...FORMAS_PAGO_COMPRA]).toEqual(['efectivo', 'digital', 'mixto']);
  });
});

describe('compraInputSchema', () => {
  it('acepta una compra simple sin montos ni proveedor', () => {
    const data = compraInputSchema.parse(compraValida());
    expect(data.formaPago).toBe('efectivo');
    expect(data.proveedorNombre).toBeUndefined();
  });

  it('acepta un pago mixto coherente', () => {
    const data = compraInputSchema.parse(
      compraValida({ formaPago: 'mixto', montoEfectivo: 40, montoDigital: 60 })
    );
    expect(data.montoEfectivo).toBe(40);
    expect(data.montoDigital).toBe(60);
  });

  it('tolera un centavo de diferencia en la suma del mixto', () => {
    expect(() =>
      compraInputSchema.parse(
        compraValida({ formaPago: 'mixto', montoEfectivo: 40, montoDigital: 60.01 })
      )
    ).not.toThrow();
  });

  it('rechaza mixtos con partes en cero, ausentes o que no suman el total', () => {
    const invalidos = [
      { montoEfectivo: 0, montoDigital: 100 },
      { montoEfectivo: 100, montoDigital: 0 },
      { montoEfectivo: 40, montoDigital: 59 },
      { montoEfectivo: 40 },
      {},
    ];
    for (const montos of invalidos) {
      expect(() =>
        compraInputSchema.parse(compraValida({ formaPago: 'mixto', ...montos }))
      ).toThrow();
    }
  });

  it('acepta proveedorNombre como texto, null o ausente', () => {
    expect(
      compraInputSchema.parse(compraValida({ proveedorNombre: '  La Estrella  ' }))
        .proveedorNombre
    ).toBe('La Estrella');
    expect(compraInputSchema.parse(compraValida({ proveedorNombre: null })).proveedorNombre).toBeNull();
    expect(() =>
      compraInputSchema.parse(compraValida({ proveedorNombre: 'x'.repeat(121) }))
    ).toThrow();
  });

  it('rechaza formas de pago desconocidas y compras sin items', () => {
    expect(() => compraInputSchema.parse(compraValida({ formaPago: 'cheque' }))).toThrow();
    expect(() => compraInputSchema.parse(compraValida({ items: [] }))).toThrow();
  });
});

describe('usuarioDisponibleQuerySchema', () => {
  it('normaliza el usuario a minúsculas y acepta exceptoId opcional', () => {
    expect(usuarioDisponibleQuerySchema.parse({ usuario: '  Ana_QA1 ' })).toEqual({
      usuario: 'ana_qa1',
    });
    expect(
      usuarioDisponibleQuerySchema.parse({ usuario: 'Ana.QA-1', exceptoId: UUID })
    ).toEqual({ usuario: 'ana.qa-1', exceptoId: UUID });
  });

  it('rechaza usuarios demasiado cortos, largos o con símbolos', () => {
    for (const usuario of ['ab', 'x'.repeat(41), 'ana qa', 'ana@qa', '']) {
      expect(() => usuarioDisponibleQuerySchema.parse({ usuario })).toThrow();
    }
  });

  it('rechaza un exceptoId que no sea UUID', () => {
    expect(() =>
      usuarioDisponibleQuerySchema.parse({ usuario: 'anaqa', exceptoId: 'no-es-uuid' })
    ).toThrow();
  });
});

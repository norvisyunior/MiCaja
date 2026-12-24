import { describe, expect, it } from 'vitest';
import {
  activacionSchema,
  registroPublicoSchema,
  registroSchema,
  syncPushSchema,
  usuarioLoginSchema,
  ventaInputSchema,
} from '@micaja/shared';

describe('activacionSchema', () => {
  it('normaliza el código a mayúsculas', () => {
    const data = activacionSchema.parse({
      codigo: 'micaja-abcd-2345-wxyz',
      fingerprint: 'fingerprint-123',
      nombre: 'Caja mostrador',
      plataforma: 'android',
      appVersion: '1.0.0',
    });
    expect(data.codigo).toBe('MICAJA-ABCD-2345-WXYZ');
  });

  it('rechaza un código mal formado', () => {
    expect(() =>
      activacionSchema.parse({
        codigo: 'ABC',
        fingerprint: 'fingerprint-123',
        nombre: 'Caja',
        plataforma: 'android',
      })
    ).toThrow();
  });
});

describe('usuarioLoginSchema', () => {
  it('normaliza el usuario y exige PIN de cuatro dígitos', () => {
    const data = usuarioLoginSchema.parse({
      usuario: '  AnaQA  ',
      pin: '1234',
      fingerprint: 'web-12345678',
      nombre: 'Chrome',
      plataforma: 'web',
    });
    expect(data.usuario).toBe('anaqa');
    expect(data.appVersion).toBe('');
  });

  it('rechaza un PIN fuera de formato', () => {
    expect(() =>
      usuarioLoginSchema.parse({
        usuario: 'anaqa',
        pin: '12',
        fingerprint: 'web-12345678',
        nombre: 'Chrome',
        plataforma: 'web',
      })
    ).toThrow();
  });
});

describe('ventaInputSchema', () => {
  const venta = {
    localId: '11111111-1111-4111-8111-111111111111',
    usuarioId: '22222222-2222-4222-8222-222222222222',
    fechaCliente: '2026-11-13T10:00:00.000Z',
    subtotal: 10,
    descuentoPct: 0,
    total: 10,
    formaPago: 'efectivo',
    montoEfectivo: 10,
    montoDigital: 0,
    items: [
      {
        productoId: '33333333-3333-4333-8333-333333333333',
        nombre: 'Café',
        precioUnitario: 10,
        cantidad: 1,
        subtotal: 10,
      },
    ],
  };

  it('acepta una venta válida', () => {
    expect(ventaInputSchema.parse(venta).items).toHaveLength(1);
  });

  it('rechaza una venta sin items', () => {
    expect(() => ventaInputSchema.parse({ ...venta, items: [] })).toThrow();
  });

  it('rechaza descuentos fuera de rango', () => {
    expect(() => ventaInputSchema.parse({ ...venta, descuentoPct: 150 })).toThrow();
  });
});

describe('registroSchema', () => {
  it('aplica el plan básico por defecto', () => {
    const data = registroSchema.parse({
      nombre: 'Bodega La Esquina',
      propietario: 'María',
    });
    expect(data.planCodigo).toBe('basico');
  });

  it('rechaza un plan vacío', () => {
    expect(() =>
      registroSchema.parse({
        nombre: 'Bodega',
        propietario: 'María',
        planCodigo: '',
      })
    ).toThrow();
  });
});

describe('registroPublicoSchema', () => {
  const base = {
    nombre: 'Bodega',
    propietario: 'María',
    fingerprint: 'fingerprint-123',
    nombreDispositivo: 'Caja mostrador',
    plataforma: 'android' as const,
  };
  const pinHash = `sha256it$1000$${'a'.repeat(32)}$${'b'.repeat(64)}`;

  it('exige la identidad de la instalación', () => {
    expect(() =>
      registroPublicoSchema.parse({
        nombre: 'Bodega',
        propietario: 'María',
      })
    ).toThrow();

    const data = registroPublicoSchema.parse(base);
    expect(data.appVersion).toBe('');
  });

  it('normaliza el usuario nuevo y exige su pinHash junto a él', () => {
    const data = registroPublicoSchema.parse({
      ...base,
      usuario: '  Ana_QA1  ',
      pinHash,
    });
    expect(data.usuario).toBe('ana_qa1');

    expect(() =>
      registroPublicoSchema.parse({ ...base, usuario: 'anaqa' })
    ).toThrow();
    expect(() =>
      registroPublicoSchema.parse({ ...base, pinHash })
    ).toThrow();
    expect(() =>
      registroPublicoSchema.parse({ ...base, usuario: 'ana qa', pinHash })
    ).toThrow();
  });
});

describe('syncPushSchema', () => {
  it('limita el lote a 100 operaciones', () => {
    const operaciones = Array.from({ length: 101 }, () => ({
      operationId: '11111111-1111-4111-8111-111111111111',
      tipo: 'venta',
      timestamp: Date.now(),
      payload: {},
    }));
    expect(() =>
      syncPushSchema.parse({
        deviceId: '22222222-2222-4222-8222-222222222222',
        operations: operaciones,
      })
    ).toThrow();
  });
});

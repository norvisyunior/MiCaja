import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeLicenseToken, LICENSE_FEATURES } from '@micaja/shared';
import {
  construirPayloadLicencia,
  estadoLicenciaEfectiva,
  featuresPruebaGratis,
  firmarLicenciaConClave,
  PRUEBA_GRATIS_DIAS,
  PRUEBA_GRATIS_GRACE_DIAS,
  vencimientoPruebaGratis,
  verificarLicenciaConClave,
} from '../src/services/licencias';

function claves(): { privada: string; publica: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    privada: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    publica: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  };
}

describe('firma de licencias', () => {
  it('firma y verifica un payload Ed25519', () => {
    const { privada, publica } = claves();
    const payload = construirPayloadLicencia({
      licenseId: '11111111-1111-4111-8111-111111111111',
      empresaId: '22222222-2222-4222-8222-222222222222',
      plan: 'pro',
      features: ['ventas', 'inventario'],
      venceEn: new Date('2030-01-01T00:00:00.000Z'),
      graceDias: 7,
    });

    const token = firmarLicenciaConClave(payload, privada);
    expect(verificarLicenciaConClave(token, publica)).toBe(true);
    expect(payload.deviceId).toBeNull();
    expect(decodeLicenseToken(token)).toEqual(payload);
  });

  it('rechaza una firma manipulada', () => {
    const { privada, publica } = claves();
    const payload = construirPayloadLicencia({
      licenseId: '11111111-1111-4111-8111-111111111111',
      empresaId: '22222222-2222-4222-8222-222222222222',
      deviceId: '33333333-3333-4333-8333-333333333333',
      plan: 'basico',
      features: ['ventas'],
      venceEn: new Date('2030-01-01T00:00:00.000Z'),
      graceDias: 0,
    });

    const token = firmarLicenciaConClave(payload, privada);
    const [cuerpo, firma] = token.split('.');
    const alterado = `${cuerpo.slice(0, -1)}${cuerpo.endsWith('A') ? 'B' : 'A'}.${firma}`;
    expect(verificarLicenciaConClave(alterado, publica)).toBe(false);
  });

  it('rechaza una clave pública distinta', () => {
    const { privada } = claves();
    const { publica: otraPublica } = claves();
    const payload = construirPayloadLicencia({
      licenseId: '11111111-1111-4111-8111-111111111111',
      empresaId: '22222222-2222-4222-8222-222222222222',
      deviceId: '33333333-3333-4333-8333-333333333333',
      plan: 'basico',
      features: ['ventas'],
      venceEn: new Date('2030-01-01T00:00:00.000Z'),
      graceDias: 0,
    });

    const token = firmarLicenciaConClave(payload, privada);
    expect(verificarLicenciaConClave(token, otraPublica)).toBe(false);
  });
});

describe('prueba gratis de 7 días', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fija el vencimiento exactamente a los 7 días con todas las funciones y sin gracia', () => {
    const desde = new Date('2026-01-01T00:00:00.000Z');
    const vence = vencimientoPruebaGratis(desde);
    expect(PRUEBA_GRATIS_DIAS).toBe(7);
    expect(PRUEBA_GRATIS_GRACE_DIAS).toBe(0);
    expect(vence.getTime() - desde.getTime()).toBe(7 * 86_400_000);
    expect(featuresPruebaGratis()).toEqual([...LICENSE_FEATURES]);

    const payload = construirPayloadLicencia({
      licenseId: '11111111-1111-4111-8111-111111111111',
      empresaId: '22222222-2222-4222-8222-222222222222',
      plan: 'basico',
      features: featuresPruebaGratis(),
      venceEn: vence,
      graceDias: PRUEBA_GRATIS_GRACE_DIAS,
    });
    expect(payload.exp).toBe(Math.floor(vence.getTime() / 1000));
    expect(payload.graceUntil).toBe(payload.exp);
    expect(payload.features).toEqual([...LICENSE_FEATURES]);
  });

  it('marca vencida justo al cumplirse los 7 días, sin periodo de gracia', () => {
    const vence = new Date('2026-01-08T00:00:00.000Z');
    const licencia = { estado: 'activa', vence_en: vence, grace_dias: 0 };

    vi.useFakeTimers();
    vi.setSystemTime(new Date(vence.getTime() - 1));
    expect(estadoLicenciaEfectiva(licencia)).toBe('activa');

    vi.setSystemTime(vence);
    expect(estadoLicenciaEfectiva(licencia)).toBe('vencida');
  });
});

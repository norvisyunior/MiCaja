import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SQLiteDatabase } from 'expo-sqlite';
import {
  consultarDisponibilidadDispositivo,
  consultarDisponibilidadPublica,
} from './disponibilidadUsuario';

function dbConSettings(valores: Record<string, string>): SQLiteDatabase {
  return {
    getFirstAsync: async (_sql: string, clave: unknown) => {
      const valor = valores[String(clave)];
      return valor === undefined ? null : { valor };
    },
  } as unknown as SQLiteDatabase;
}

function respuestaJson(cuerpo: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(cuerpo),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('consultarDisponibilidadPublica', () => {
  it('traduce la respuesta del endpoint público a disponible u ocupado', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(respuestaJson({ usuario: 'ana', disponible: true }))
      .mockResolvedValueOnce(respuestaJson({ usuario: 'ana', disponible: false }));
    vi.stubGlobal('fetch', fetch);
    const db = dbConSettings({ sync_server_url: 'http://servidor.test' });

    await expect(consultarDisponibilidadPublica(db, ' ANA ')).resolves.toBe('disponible');
    await expect(consultarDisponibilidadPublica(db, 'ana')).resolves.toBe('ocupado');

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'http://servidor.test/api/registro/usuario-disponible?usuario=ana',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('trata un backend sin el endpoint como no verificado', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => respuestaJson({ error: 'NO_ENCONTRADO' }, 404))
    );
    const db = dbConSettings({ sync_server_url: 'http://servidor.test' });

    await expect(consultarDisponibilidadPublica(db, 'ana')).resolves.toBe('no_verificado');
  });

  it('propaga los errores de red en el registro público', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('sin red');
      })
    );
    const db = dbConSettings({ sync_server_url: 'http://servidor.test' });

    await expect(consultarDisponibilidadPublica(db, 'ana')).rejects.toMatchObject({
      codigo: 'SIN_CONEXION',
    });
  });
});

describe('consultarDisponibilidadDispositivo', () => {
  it('consulta con token y excluye el propio usuario al editar', async () => {
    const fetch = vi.fn(async () =>
      respuestaJson({ usuario: 'ana', disponible: true })
    );
    vi.stubGlobal('fetch', fetch);
    const db = dbConSettings({
      sync_server_url: 'http://servidor.test',
      device_token: 'token-device',
    });

    await expect(
      consultarDisponibilidadDispositivo(db, 'ANA', '22222222-2222-4222-8222-222222222222')
    ).resolves.toBe('disponible');

    expect(fetch).toHaveBeenCalledWith(
      'http://servidor.test/api/device/usuario-disponible?usuario=ana&exceptoId=22222222-2222-4222-8222-222222222222',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer token-device' }),
      })
    );
  });

  it('informa ocupado cuando el endpoint dice que no está disponible', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => respuestaJson({ usuario: 'ana', disponible: false }))
    );
    const db = dbConSettings({
      sync_server_url: 'http://servidor.test',
      device_token: 'token-device',
    });

    await expect(consultarDisponibilidadDispositivo(db, 'ana')).resolves.toBe('ocupado');
  });

  it('no llama a la red sin token o si falla la conexión', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const sinToken = dbConSettings({ sync_server_url: 'http://servidor.test' });
    await expect(consultarDisponibilidadDispositivo(sinToken, 'ana')).resolves.toBe(
      'no_verificado'
    );
    expect(fetch).not.toHaveBeenCalled();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('sin red');
      })
    );
    const conToken = dbConSettings({
      sync_server_url: 'http://servidor.test',
      device_token: 'token-device',
    });
    await expect(consultarDisponibilidadDispositivo(conToken, 'ana')).resolves.toBe(
      'no_verificado'
    );
  });
});

import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import {
  activarDispositivo,
  desvincularDispositivo,
  ErrorApi,
  type RespuestaActivacion,
} from '../api/cliente';
import {
  CLAVE_CODIGO_PENDIENTE,
  CLAVE_DISPOSITIVO_SERVIDOR,
  CLAVE_ESTADO_LICENCIA_SERVIDOR,
  CLAVE_EMPRESA_SERVIDOR,
  CLAVE_FINGERPRINT_DISPOSITIVO,
  CLAVE_LICENCIA_TOKEN,
  CLAVE_LICENCIA_VERIFICADA,
  CLAVE_NOMBRE_DISPOSITIVO,
  CLAVE_ROL_ACTIVACION,
  CLAVE_TOKEN_DISPOSITIVO,
  CLAVE_VIA_ACTIVACION,
  leerSetting,
} from '../api/config';
import { ahoraIso, obtenerContextoLocal } from '../db/contexto';
import { guardarSetting } from '../db/repos/settings';
import { obtenerFingerprintDispositivo } from './fingerprint';
import {
  evaluarTokenLicencia,
  guardarLicenciaLocal,
  licenciaSinToken,
} from '../licencias/verificar';
import { useSync } from '../store/sync';

export const APP_VERSION = '1.0.0';

export function plataformaActual(): 'android' | 'ios' | 'web' {
  if (Platform.OS === 'ios' || Platform.OS === 'web') return Platform.OS;
  return 'android';
}

export async function nombreDispositivoPorDefecto(db: SQLiteDatabase): Promise<string> {
  const guardado = await leerSetting(db, CLAVE_NOMBRE_DISPOSITIVO);
  if (guardado) return guardado;
  const plataforma = plataformaActual();
  return `MiCaja ${plataforma === 'ios' ? 'iPhone' : plataforma === 'web' ? 'Web' : 'Android'}`;
}

/**
 * Una licencia pertenece al negocio, nunca al teléfono. Al crear un negocio
 * nuevo se descarta cualquier sesión/token anterior: aunque el mismo dispositivo
 * ya estuviera activado en otro negocio, el nuevo nace sin licencia.
 */
export async function reiniciarLicenciaDelNegocio(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM licencia_local`);
    await db.runAsync(`DELETE FROM dispositivo_local`);
    await db.runAsync(`DELETE FROM sync_meta`);
    await db.runAsync(`DELETE FROM sync_outbox`);
    await db.runAsync(
      `DELETE FROM settings WHERE clave IN (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      CLAVE_LICENCIA_TOKEN,
      CLAVE_LICENCIA_VERIFICADA,
      CLAVE_ESTADO_LICENCIA_SERVIDOR,
      'licencia_ultima_verificacion',
      CLAVE_EMPRESA_SERVIDOR,
      CLAVE_DISPOSITIVO_SERVIDOR,
      CLAVE_TOKEN_DISPOSITIVO,
      CLAVE_CODIGO_PENDIENTE,
      CLAVE_ROL_ACTIVACION,
      CLAVE_VIA_ACTIVACION,
      'sync_aplazados',
      'sync_pin_hashes_hecho',
      'sync_snapshot_hecho',
      'ultimo_sync_en'
    );
  });
  useSync.setState({ licencia: licenciaSinToken(null), modoConsulta: false });
}

/**
 * Sesión de un negocio pendiente, vencido o suspendido: el dispositivo queda
 * vinculado para poder entrar, consultar los datos y renovar la licencia. Sin
 * token firmado no se pueden operar ventas ni turnos, pero el acceso está
 * garantizado.
 */
export async function guardarSesionSinLicencia(
  db: SQLiteDatabase,
  respuesta: {
    token: string;
    empresa: { id: string };
    dispositivo: { id: string; nombre: string; plataforma: string };
    estadoLicencia?: string | null;
  }
): Promise<void> {
  const ahora = ahoraIso();
  const contexto = await obtenerContextoLocal(db);

  await guardarSetting(db, CLAVE_TOKEN_DISPOSITIVO, respuesta.token);
  await guardarSetting(db, CLAVE_EMPRESA_SERVIDOR, respuesta.empresa.id);
  await guardarSetting(db, CLAVE_DISPOSITIVO_SERVIDOR, respuesta.dispositivo.id);
  await guardarSetting(db, CLAVE_NOMBRE_DISPOSITIVO, respuesta.dispositivo.nombre);
  await guardarSetting(db, CLAVE_LICENCIA_TOKEN, '');
  await guardarSetting(db, CLAVE_LICENCIA_VERIFICADA, '');
  await guardarSetting(db, CLAVE_ESTADO_LICENCIA_SERVIDOR, respuesta.estadoLicencia ?? '');

  await db.runAsync(`DELETE FROM licencia_local`);
  await db.runAsync(
    `INSERT INTO dispositivo_local
       (device_id, empresa_id, nombre, plataforma, app_version, activado_en, last_sync_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(device_id) DO UPDATE SET
       nombre = excluded.nombre,
       plataforma = excluded.plataforma,
       app_version = excluded.app_version,
       activado_en = excluded.activado_en`,
    contexto.deviceId,
    contexto.empresaId,
    respuesta.dispositivo.nombre,
    respuesta.dispositivo.plataforma,
    APP_VERSION,
    ahora
  );

  const estadoSinLicencia = respuesta.estadoLicencia ?? null;
  useSync.setState({
    licencia: licenciaSinToken(estadoSinLicencia),
    modoConsulta: estadoSinLicencia === 'vencida',
  });
}

export async function guardarActivacion(
  db: SQLiteDatabase,
  respuesta: RespuestaActivacion
): Promise<void> {
  const ahora = ahoraIso();
  const contexto = await obtenerContextoLocal(db);
  const resultado = evaluarTokenLicencia(respuesta.licencia, {
    empresaId: respuesta.empresa.id,
    deviceId: respuesta.dispositivo.id,
  });
  if (resultado.estado === 'invalida') {
    throw new Error('La licencia recibida del servidor no es válida para este dispositivo.');
  }

  await guardarSetting(db, CLAVE_TOKEN_DISPOSITIVO, respuesta.token);
  await guardarSetting(db, CLAVE_LICENCIA_TOKEN, respuesta.licencia);
  await guardarSetting(db, CLAVE_EMPRESA_SERVIDOR, respuesta.empresa.id);
  await guardarSetting(db, CLAVE_DISPOSITIVO_SERVIDOR, respuesta.dispositivo.id);
  await guardarSetting(db, CLAVE_NOMBRE_DISPOSITIVO, respuesta.dispositivo.nombre);
  await guardarSetting(db, CLAVE_LICENCIA_VERIFICADA, ahora);
  await guardarSetting(db, CLAVE_ESTADO_LICENCIA_SERVIDOR, '');

  await db.runAsync(
    `INSERT INTO dispositivo_local
       (device_id, empresa_id, nombre, plataforma, app_version, activado_en, last_sync_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(device_id) DO UPDATE SET
       nombre = excluded.nombre,
       plataforma = excluded.plataforma,
       app_version = excluded.app_version,
       activado_en = excluded.activado_en`,
    contexto.deviceId,
    contexto.empresaId,
    respuesta.dispositivo.nombre,
    respuesta.dispositivo.plataforma,
    APP_VERSION,
    ahora
  );

  await guardarLicenciaLocal(db, resultado);
  useSync.setState({
    error: null,
    errorCodigo: null,
    licencia: resultado,
    modoConsulta: false,
  });
}

export interface DatosLocales {
  usuarios: number;
  ventas: number;
  gastos: number;
  movimientosCaja: number;
  conteos: number;
  outbox: number;
}

export async function contarDatosLocales(db: SQLiteDatabase): Promise<DatosLocales> {
  const usuarios = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM usuarios`
  );
  const ventas = await db.getFirstAsync<{ total: number }>(`SELECT COUNT(*) AS total FROM ventas`);
  const gastos = await db.getFirstAsync<{ total: number }>(`SELECT COUNT(*) AS total FROM gastos`);
  const movimientosCaja = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM movimientos_caja`
  );
  const conteos = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM conteos_inventario`
  );
  const outbox = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM sync_outbox`
  );
  return {
    usuarios: usuarios?.total ?? 0,
    ventas: ventas?.total ?? 0,
    gastos: gastos?.total ?? 0,
    movimientosCaja: movimientosCaja?.total ?? 0,
    conteos: conteos?.total ?? 0,
    outbox: outbox?.total ?? 0,
  };
}

/**
 * Un dispositivo que se une como trabajador debe ver el catálogo del negocio,
 * no el catálogo local. Solo se llama cuando no hay cuentas ni ventas, así
 * que no puede borrar el negocio local de nadie.
 */
export async function limpiarDatosLocales(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM proveedores`);
    await db.runAsync(`DELETE FROM compra_items`);
    await db.runAsync(`DELETE FROM compras`);
    await db.runAsync(`DELETE FROM venta_items`);
    await db.runAsync(`DELETE FROM ventas`);
    await db.runAsync(`DELETE FROM movimientos_inventario`);
    await db.runAsync(`DELETE FROM gastos`);
    await db.runAsync(`DELETE FROM movimientos_caja`);
    await db.runAsync(`DELETE FROM conteos_inventario`);
    await db.runAsync(`DELETE FROM turnos_caja`);
    await db.runAsync(`DELETE FROM productos`);
    await db.runAsync(`DELETE FROM categorias`);
    await db.runAsync(`DELETE FROM sync_outbox`);
    await db.runAsync(`DELETE FROM sync_meta`);
    await db.runAsync(
      `DELETE FROM settings WHERE clave IN (
         'nombre_negocio', 'moneda', 'simbolo_moneda',
          'sync_snapshot_hecho', 'ultimo_sync_en', 'codigo_activacion_pendiente',
          'sync_aplazados', 'sync_pin_hashes_hecho'
        )`
    );
  });
}

/**
 * Borra todo el contenido del negocio en este teléfono. Se usa únicamente
 * cuando el usuario confirma entrar a otro negocio en el mismo dispositivo:
 * de lo contrario las cuentas, ventas y el inventario de dos negocios se
 * mezclarían. Conserva las preferencias de la app y la identidad local.
 */
export async function restablecerDispositivo(db: SQLiteDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM proveedores`);
    await db.runAsync(`DELETE FROM compra_items`);
    await db.runAsync(`DELETE FROM compras`);
    await db.runAsync(`DELETE FROM venta_items`);
    await db.runAsync(`DELETE FROM ventas`);
    await db.runAsync(`DELETE FROM movimientos_inventario`);
    await db.runAsync(`DELETE FROM gastos`);
    await db.runAsync(`DELETE FROM movimientos_caja`);
    await db.runAsync(`DELETE FROM conteos_inventario`);
    await db.runAsync(`DELETE FROM turnos_caja`);
    await db.runAsync(`DELETE FROM productos`);
    await db.runAsync(`DELETE FROM categorias`);
    await db.runAsync(`DELETE FROM usuarios`);
    await db.runAsync(`DELETE FROM sync_outbox`);
    await db.runAsync(`DELETE FROM sync_meta`);
    await db.runAsync(`DELETE FROM dispositivo_local`);
    await db.runAsync(`DELETE FROM licencia_local`);
    await db.runAsync(
      `DELETE FROM settings WHERE clave NOT IN (
         'empresa_id', 'device_id', 'tema', 'sync_server_url',
         'nombre_dispositivo', 'licencia_clave_publica'
       )`
    );
  });
}

/**
 * La invitación se consumió en el servidor, pero este dispositivo ya tenía un
 * negocio local: se deshace la vinculación para no mezclar dos negocios y se
 * dejan intactos los datos locales.
 */
async function deshacerActivacionInvitacion(
  db: SQLiteDatabase,
  token: string
): Promise<void> {
  try {
    await guardarSetting(db, CLAVE_TOKEN_DISPOSITIVO, token);
    await desvincularDispositivo(db, {});
  } catch {
    // Sin red no se puede liberar la plaza; se pide al administrador retirarla.
  } finally {
    await olvidarActivacionLocal(db);
    await guardarSetting(db, CLAVE_CODIGO_PENDIENTE, '');
  }
}

export async function activarConCodigo(
  db: SQLiteDatabase,
  codigo: string,
  nombre?: string,
  opciones: { reemplazarA?: string } = {}
): Promise<RespuestaActivacion> {
  // La misma huella que usa el login: si este dispositivo ya entró a la nube,
  // la activación debe reutilizar su fila en vez de crear un dispositivo
  // duplicado con el id local.
  const fingerprint = await obtenerFingerprintDispositivo(db);
  const nombreFinal = nombre?.trim() || (await nombreDispositivoPorDefecto(db));

  const respuesta = await activarDispositivo(db, {
    codigo: codigo.trim().toUpperCase(),
    fingerprint,
    nombre: nombreFinal.slice(0, 80),
    plataforma: plataformaActual(),
    appVersion: APP_VERSION,
    ...(opciones.reemplazarA ? { reemplazarA: opciones.reemplazarA } : {}),
  });

  const esInvitacion = respuesta.via === 'invitacion';
  const rol: 'propietario' | 'admin' | 'dependiente' = esInvitacion
    ? respuesta.rol === 'admin'
      ? 'admin'
      : 'dependiente'
    : 'propietario';

  if (esInvitacion) {
    const datos = await contarDatosLocales(db);
    if (
      datos.usuarios > 0 ||
      datos.ventas > 0 ||
      datos.gastos > 0 ||
      datos.movimientosCaja > 0 ||
      datos.conteos > 0 ||
      datos.outbox > 0
    ) {
      await deshacerActivacionInvitacion(db, respuesta.token);
      throw new ErrorApi(
        'DISPOSITIVO_CON_DATOS',
        'Este dispositivo ya tiene cuentas o ventas de un negocio local. Las invitaciones son para instalaciones nuevas: borra los datos de la app o usa otro teléfono, y pide una invitación nueva.',
        409
      );
    }
    await limpiarDatosLocales(db);
  }

  await guardarActivacion(db, respuesta);
  // Se guarda para que un login posterior reutilice exactamente la misma
  // huella y no registre un segundo dispositivo para esta instalación.
  await guardarSetting(db, CLAVE_FINGERPRINT_DISPOSITIVO, fingerprint);
  await guardarSetting(db, CLAVE_ROL_ACTIVACION, rol);
  await guardarSetting(db, CLAVE_VIA_ACTIVACION, esInvitacion ? 'invitacion' : 'codigo');
  return respuesta;
}

/**
 * El dispositivo se desvinculó del negocio: se olvida la activación local
 * (token y licencia) para que la app vuelva a pedir un código. Los datos
 * del negocio NO se borran; quedan para consulta o para reactivar.
 */
export async function olvidarActivacionLocal(db: SQLiteDatabase): Promise<void> {
  await guardarSetting(db, CLAVE_TOKEN_DISPOSITIVO, '');
  await guardarSetting(db, CLAVE_LICENCIA_TOKEN, '');
  await guardarSetting(db, CLAVE_LICENCIA_VERIFICADA, '');
  await guardarSetting(db, CLAVE_VIA_ACTIVACION, '');
  await guardarSetting(db, CLAVE_ESTADO_LICENCIA_SERVIDOR, '');
  await db.runAsync(`DELETE FROM licencia_local`);
  useSync.setState({ licencia: licenciaSinToken(null), modoConsulta: false });
}

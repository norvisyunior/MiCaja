import type { SQLiteDatabase } from 'expo-sqlite';
import {
  consultarUsuarioDisponible,
  consultarUsuarioDisponiblePublico,
  ErrorApi,
} from '../api/cliente';
import { leerTokenDispositivo } from '../api/config';
import { normalizarUsuario } from '../utils/usuario';

export type DisponibilidadUsuario = 'disponible' | 'ocupado' | 'no_verificado';

function endpointNoDisponible(error: unknown): boolean {
  return error instanceof ErrorApi && (error.estado === 404 || error.codigo === 'NO_ENCONTRADO');
}

/**
 * Consulta pública previa al registro. Si el backend todavía no tiene el
 * endpoint de disponibilidad (404) devuelve `no_verificado` para conservar la
 * compatibilidad; los errores de red se propagan porque el registro necesita
 * conexión de todas formas.
 */
export async function consultarDisponibilidadPublica(
  db: SQLiteDatabase,
  usuario: string
): Promise<DisponibilidadUsuario> {
  try {
    const respuesta = await consultarUsuarioDisponiblePublico(db, normalizarUsuario(usuario));
    return respuesta.disponible ? 'disponible' : 'ocupado';
  } catch (error) {
    if (endpointNoDisponible(error)) return 'no_verificado';
    throw error;
  }
}

/**
 * Consulta autenticada desde un dispositivo ya activado. Es una comprobación
 * previa best-effort: sin conexión o contra un backend anterior se permite
 * seguir con el flujo offline-first y el índice único del servidor rechazará
 * cualquier duplicado al sincronizar.
 */
export async function consultarDisponibilidadDispositivo(
  db: SQLiteDatabase,
  usuario: string,
  exceptoId?: string
): Promise<DisponibilidadUsuario> {
  let token: string | null = null;
  try {
    token = await leerTokenDispositivo(db);
  } catch {
    token = null;
  }
  if (!token) return 'no_verificado';

  try {
    const respuesta = await consultarUsuarioDisponible(
      db,
      normalizarUsuario(usuario),
      exceptoId
    );
    return respuesta.disponible ? 'disponible' : 'ocupado';
  } catch {
    return 'no_verificado';
  }
}

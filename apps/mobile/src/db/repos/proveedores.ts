import type { SQLiteDatabase } from 'expo-sqlite';
import type { Proveedor } from '../../types';
import type { ProveedorDatos } from '../../utils/proveedores';
import { ahoraIso, nuevoUuid, obtenerContextoLocal } from '../contexto';

interface FilaProveedor {
  id: number;
  uuid: string;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  productos_frecuentes: string | null;
  dias_reposicion: number | null;
  notas: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

const CAMPOS = `id, uuid, nombre, contacto, telefono, productos_frecuentes,
                dias_reposicion, notas, version, created_at, updated_at, deleted_at`;

const A_PROVEEDOR = (f: FilaProveedor): Proveedor => ({
  id: f.id,
  uuid: f.uuid,
  nombre: f.nombre,
  contacto: f.contacto,
  telefono: f.telefono,
  productosFrecuentes: f.productos_frecuentes,
  diasReposicion: f.dias_reposicion,
  notas: f.notas,
  version: f.version,
  createdAt: f.created_at,
  updatedAt: f.updated_at,
  deletedAt: f.deleted_at,
});

function validarDatos(datos: ProveedorDatos): void {
  if (typeof datos.nombre !== 'string' || datos.nombre.trim().length === 0) {
    throw new Error('PROVEEDOR_INVALIDO');
  }
  if (
    datos.diasReposicion !== null &&
    (!Number.isInteger(datos.diasReposicion) ||
      datos.diasReposicion < 1 ||
      datos.diasReposicion > 365)
  ) {
    throw new Error('PROVEEDOR_INVALIDO');
  }
}

/** Proveedores activos del negocio, ordenados por nombre. */
export async function listarProveedores(db: SQLiteDatabase): Promise<Proveedor[]> {
  const contexto = await obtenerContextoLocal(db);
  const filas = await db.getAllAsync<FilaProveedor>(
    `SELECT ${CAMPOS}
     FROM proveedores
     WHERE empresa_id = ? AND deleted_at IS NULL
     ORDER BY nombre COLLATE NOCASE, id`,
    contexto.empresaId
  );
  return filas.map(A_PROVEEDOR);
}

export async function obtenerProveedor(
  db: SQLiteDatabase,
  id: number
): Promise<Proveedor | null> {
  const contexto = await obtenerContextoLocal(db);
  const fila = await db.getFirstAsync<FilaProveedor>(
    `SELECT ${CAMPOS}
     FROM proveedores
     WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
    contexto.empresaId,
    id
  );
  return fila ? A_PROVEEDOR(fila) : null;
}

export async function crearProveedor(
  db: SQLiteDatabase,
  datos: ProveedorDatos
): Promise<Proveedor> {
  validarDatos(datos);
  let creado: Proveedor | null = null;

  await db.withTransactionAsync(async () => {
    const contexto = await obtenerContextoLocal(db);
    const ahora = ahoraIso();
    const res = await db.runAsync(
      `INSERT INTO proveedores
         (uuid, empresa_id, nombre, contacto, telefono, productos_frecuentes,
          dias_reposicion, notas, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      nuevoUuid(),
      contexto.empresaId,
      datos.nombre.trim(),
      datos.contacto,
      datos.telefono,
      datos.productosFrecuentes,
      datos.diasReposicion,
      datos.notas,
      ahora,
      ahora
    );
    const fila = await db.getFirstAsync<FilaProveedor>(
      `SELECT ${CAMPOS} FROM proveedores WHERE empresa_id = ? AND id = ?`,
      contexto.empresaId,
      res.lastInsertRowId
    );
    creado = fila ? A_PROVEEDOR(fila) : null;
  });

  if (!creado) throw new Error('PROVEEDOR_NO_CREADO');
  return creado;
}

export async function actualizarProveedor(
  db: SQLiteDatabase,
  id: number,
  datos: ProveedorDatos
): Promise<Proveedor> {
  validarDatos(datos);
  let actualizado: Proveedor | null = null;

  await db.withTransactionAsync(async () => {
    const contexto = await obtenerContextoLocal(db);
    const ahora = ahoraIso();
    const res = await db.runAsync(
      `UPDATE proveedores
       SET nombre = ?, contacto = ?, telefono = ?, productos_frecuentes = ?,
           dias_reposicion = ?, notas = ?, version = version + 1, updated_at = ?
       WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
      datos.nombre.trim(),
      datos.contacto,
      datos.telefono,
      datos.productosFrecuentes,
      datos.diasReposicion,
      datos.notas,
      ahora,
      contexto.empresaId,
      id
    );
    if (res.changes === 0) throw new Error('PROVEEDOR_NO_ENCONTRADO');
    const fila = await db.getFirstAsync<FilaProveedor>(
      `SELECT ${CAMPOS} FROM proveedores WHERE empresa_id = ? AND id = ?`,
      contexto.empresaId,
      id
    );
    actualizado = fila ? A_PROVEEDOR(fila) : null;
  });

  if (!actualizado) throw new Error('PROVEEDOR_NO_ENCONTRADO');
  return actualizado;
}

/** Borrado lógico: conserva la fila para no romper referencias ni backups. */
export async function eliminarProveedor(
  db: SQLiteDatabase,
  id: number
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const contexto = await obtenerContextoLocal(db);
    const ahora = ahoraIso();
    const res = await db.runAsync(
      `UPDATE proveedores
       SET deleted_at = ?, version = version + 1, updated_at = ?
       WHERE empresa_id = ? AND id = ? AND deleted_at IS NULL`,
      ahora,
      ahora,
      contexto.empresaId,
      id
    );
    if (res.changes === 0) throw new Error('PROVEEDOR_NO_ENCONTRADO');
  });
}

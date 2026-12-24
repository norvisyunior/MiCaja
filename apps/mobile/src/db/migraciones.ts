import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { crearPinHash, esPinHasheado } from '../utils/pin';
import { generarUsuarioDesdeNombre, normalizarUsuario } from '../utils/usuario';

export const DATABASE_VERSION = 13;

async function existeTabla(db: SQLiteDatabase, tabla: string): Promise<boolean> {
  const fila = await db.getFirstAsync<{ n: number }>(
    `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`,
    tabla
  );
  return (fila?.n ?? 0) > 0;
}

async function columnasDeTabla(db: SQLiteDatabase, tabla: string): Promise<Set<string>> {
  const columnas = await db.getAllAsync<{ name: string }>(`PRAGMA table_info("${tabla}")`);
  return new Set(columnas.map((columna) => columna.name));
}

async function agregarColumnas(
  db: SQLiteDatabase,
  tabla: string,
  definiciones: Array<[nombre: string, definicion: string]>
): Promise<void> {
  if (!(await existeTabla(db, tabla))) return;
  const existentes = await columnasDeTabla(db, tabla);
  const faltantes = definiciones
    .filter(([nombre]) => !existentes.has(nombre))
    .map(([nombre, definicion]) => `ALTER TABLE "${tabla}" ADD COLUMN ${nombre} ${definicion}`);
  if (faltantes.length > 0) {
    await db.execAsync(faltantes.join(';'));
  }
}

export async function asegurarSinImagenesProducto(db: SQLiteDatabase): Promise<void> {
  if (!(await existeTabla(db, 'productos'))) return;
  if (!(await columnasDeTabla(db, 'productos')).has('imagen')) return;

  try {
    await db.execAsync(`ALTER TABLE productos DROP COLUMN imagen`);
    return;
  } catch {
    // SQLite antiguo: se reconstruye la tabla sin la columna.
  }

  await db.execAsync(`PRAGMA foreign_keys = OFF`);
  try {
    await db.execAsync(`
      CREATE TABLE productos_sin_imagen (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uuid TEXT,
        empresa_id TEXT NOT NULL DEFAULT '',
        categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL,
        nombre TEXT NOT NULL,
        precio REAL NOT NULL DEFAULT 0,
        costo_unitario REAL,
        emoji TEXT NOT NULL DEFAULT '🍽️',
        color TEXT NOT NULL DEFAULT '#0EA5E9',
        orden INTEGER NOT NULL DEFAULT 0,
        activo INTEGER NOT NULL DEFAULT 1,
        stock INTEGER NOT NULL DEFAULT 0,
        stock_minimo INTEGER NOT NULL DEFAULT 5,
        version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT,
        deleted_at TEXT
      );
      INSERT INTO productos_sin_imagen
        (id, uuid, empresa_id, categoria_id, nombre, precio, costo_unitario, emoji, color,
         orden, activo, stock, stock_minimo, version, updated_at, deleted_at)
      SELECT id, uuid, empresa_id, categoria_id, nombre, precio, costo_unitario, emoji, color,
             orden, activo, stock, stock_minimo, version, updated_at, deleted_at
      FROM productos;
      DROP TABLE productos;
      ALTER TABLE productos_sin_imagen RENAME TO productos;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_productos_uuid ON productos(uuid);
      CREATE INDEX IF NOT EXISTS idx_productos_empresa ON productos(empresa_id, activo);
    `);
  } finally {
    await db.execAsync(`PRAGMA foreign_keys = ON`);
  }
}

async function leerSettingDirecto(db: SQLiteDatabase, clave: string): Promise<string> {
  const fila = await db.getFirstAsync<{ valor: string }>(
    `SELECT valor FROM settings WHERE clave = ?`,
    clave
  );
  return fila?.valor ?? '';
}

async function guardarSettingDirecto(
  db: SQLiteDatabase,
  clave: string,
  valor: string
): Promise<void> {
  await db.runAsync(
    `INSERT INTO settings (clave, valor, version, updated_at) VALUES (?, ?, 1, ?)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`,
    clave,
    valor,
    new Date().toISOString()
  );
}

async function inicializarSettingDirecto(
  db: SQLiteDatabase,
  clave: string,
  valor: string
): Promise<void> {
  await db.runAsync(
    `INSERT OR IGNORE INTO settings (clave, valor, version, updated_at) VALUES (?, ?, 1, ?)`,
    clave,
    valor,
    new Date().toISOString()
  );
}

async function rellenarUuids(
  db: SQLiteDatabase,
  tabla: string,
  empresaId: string,
  deviceId?: string
): Promise<void> {
  if (!(await existeTabla(db, tabla))) return;

  const filas = await db.getAllAsync<{ id: number; uuid: string | null }>(
    `SELECT id, uuid FROM "${tabla}" WHERE uuid IS NULL OR uuid = ''`
  );
  for (const fila of filas) {
    await db.runAsync(`UPDATE "${tabla}" SET uuid = ? WHERE id = ?`, Crypto.randomUUID(), fila.id);
  }

  await db.runAsync(
    `UPDATE "${tabla}" SET empresa_id = ? WHERE empresa_id IS NULL OR empresa_id = ''`,
    empresaId
  );

  if (deviceId) {
    await db.runAsync(
      `UPDATE "${tabla}" SET device_id = ? WHERE device_id IS NULL OR device_id = ''`,
      deviceId
    );
  }
}

/**
 * Estructura v7: identidad local, outbox, licencia y libro de inventario.
 * Es idempotente para poder reparar bases creadas por versiones intermedias.
 */
export async function asegurarEstructuraV7(db: SQLiteDatabase): Promise<void> {
  await agregarColumnas(db, 'usuarios', [
    ['uuid', 'TEXT'],
    ['empresa_id', `TEXT NOT NULL DEFAULT ''`],
    ['updated_at', 'TEXT'],
    ['deleted_at', 'TEXT'],
    ['version', 'INTEGER NOT NULL DEFAULT 1'],
  ]);
  await agregarColumnas(db, 'categorias', [
    ['uuid', 'TEXT'],
    ['empresa_id', `TEXT NOT NULL DEFAULT ''`],
    ['updated_at', 'TEXT'],
    ['deleted_at', 'TEXT'],
    ['version', 'INTEGER NOT NULL DEFAULT 1'],
  ]);
  await agregarColumnas(db, 'productos', [
    ['uuid', 'TEXT'],
    ['empresa_id', `TEXT NOT NULL DEFAULT ''`],
    ['updated_at', 'TEXT'],
    ['deleted_at', 'TEXT'],
    ['version', 'INTEGER NOT NULL DEFAULT 1'],
  ]);
  await agregarColumnas(db, 'turnos_caja', [
    ['uuid', 'TEXT'],
    ['empresa_id', `TEXT NOT NULL DEFAULT ''`],
    ['device_id', `TEXT NOT NULL DEFAULT ''`],
    ['updated_at', 'TEXT'],
  ]);
  await agregarColumnas(db, 'ventas', [
    ['uuid', 'TEXT'],
    ['empresa_id', `TEXT NOT NULL DEFAULT ''`],
    ['device_id', `TEXT NOT NULL DEFAULT ''`],
    ['updated_at', 'TEXT'],
    ['servidor_id', 'TEXT'],
    ['numero_servidor', 'INTEGER'],
  ]);
  await agregarColumnas(db, 'venta_items', [
    ['uuid', 'TEXT'],
    ['empresa_id', `TEXT NOT NULL DEFAULT ''`],
  ]);
  await agregarColumnas(db, 'settings', [
    ['version', 'INTEGER NOT NULL DEFAULT 1'],
    ['updated_at', 'TEXT'],
  ]);

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS sync_outbox (
      id TEXT PRIMARY KEY,
      empresa_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      operation_id TEXT NOT NULL,
      tipo TEXT NOT NULL,
      entidad TEXT NOT NULL,
      entidad_uuid TEXT,
      payload TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'pendiente',
      intentos INTEGER NOT NULL DEFAULT 0,
      siguiente_intento TEXT,
      ultimo_error TEXT,
      prioridad INTEGER NOT NULL DEFAULT 3,
      created_at TEXT NOT NULL,
      UNIQUE (empresa_id, operation_id)
    );

    CREATE TABLE IF NOT EXISTS sync_meta (
      entidad TEXT PRIMARY KEY,
      server_seq INTEGER NOT NULL DEFAULT 0,
      ultima_sync TEXT
    );

    CREATE TABLE IF NOT EXISTS dispositivo_local (
      device_id TEXT PRIMARY KEY,
      empresa_id TEXT NOT NULL,
      nombre TEXT NOT NULL,
      plataforma TEXT NOT NULL,
      app_version TEXT NOT NULL,
      activado_en TEXT,
      last_sync_at TEXT
    );

    CREATE TABLE IF NOT EXISTS licencia_local (
      license_id TEXT PRIMARY KEY,
      empresa_id TEXT NOT NULL,
      device_id TEXT,
      plan TEXT NOT NULL,
      features TEXT NOT NULL,
      activada_en TEXT,
      vence_en TEXT NOT NULL,
      grace_until TEXT,
      key_id TEXT NOT NULL,
      token TEXT NOT NULL,
      ultima_verificacion TEXT,
      estado TEXT NOT NULL DEFAULT 'activa'
    );

    CREATE TABLE IF NOT EXISTS movimientos_inventario (
      id TEXT PRIMARY KEY,
      empresa_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      producto_id INTEGER NOT NULL,
      producto_uuid TEXT NOT NULL,
      tipo TEXT NOT NULL,
      cantidad REAL NOT NULL,
      referencia_tipo TEXT,
      referencia_id TEXT,
      usuario_id INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_movimientos_producto
      ON movimientos_inventario(producto_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_movimientos_referencia
      ON movimientos_inventario(referencia_tipo, referencia_id);
  `);

  await agregarColumnas(db, 'sync_outbox', [['prioridad', 'INTEGER NOT NULL DEFAULT 3']]);

  let empresaId = await leerSettingDirecto(db, 'empresa_id');
  if (!empresaId) {
    empresaId = Crypto.randomUUID();
    await guardarSettingDirecto(db, 'empresa_id', empresaId);
  }

  let deviceId = await leerSettingDirecto(db, 'device_id');
  if (!deviceId) {
    deviceId = Crypto.randomUUID();
    await guardarSettingDirecto(db, 'device_id', deviceId);
  }

  await inicializarSettingDirecto(db, 'sync_server_seq', '0');
  await inicializarSettingDirecto(db, 'licencia_token', '');
  await inicializarSettingDirecto(db, 'licencia_ultima_verificacion', '');

  for (const tabla of ['usuarios', 'categorias', 'productos', 'venta_items']) {
    await rellenarUuids(db, tabla, empresaId);
  }
  for (const tabla of ['turnos_caja', 'ventas']) {
    await rellenarUuids(db, tabla, empresaId, deviceId);
  }

  const ahora = new Date().toISOString();
  for (const tabla of ['usuarios', 'categorias', 'productos', 'turnos_caja', 'ventas']) {
    if (await existeTabla(db, tabla)) {
      await db.runAsync(
        `UPDATE "${tabla}" SET updated_at = ? WHERE updated_at IS NULL`,
        ahora
      );
    }
  }

  await db.execAsync(`DROP INDEX IF EXISTS idx_usuarios_usuario;`);
  try {
    await db.execAsync(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_usuario_activo
       ON usuarios(usuario COLLATE NOCASE) WHERE deleted_at IS NULL`
    );
  } catch {
    // Si un backup antiguo trae usuarios duplicados, se corrigen desde Ajustes.
  }

  await db.execAsync(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_uuid ON usuarios(uuid);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_categorias_uuid ON categorias(uuid);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_productos_uuid ON productos(uuid);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_turnos_uuid ON turnos_caja(uuid);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_ventas_uuid ON ventas(uuid);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_ventas_local ON ventas(device_id, uuid);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_venta_items_uuid ON venta_items(uuid);

    CREATE INDEX IF NOT EXISTS idx_productos_empresa ON productos(empresa_id, activo);
    CREATE INDEX IF NOT EXISTS idx_ventas_empresa_fecha ON ventas(empresa_id, fecha_iso);
    CREATE INDEX IF NOT EXISTS idx_outbox_pendiente
      ON sync_outbox(estado, siguiente_intento, created_at);
  `);

  const plataforma =
    Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web'
      ? Platform.OS
      : 'android';

  await db.runAsync(
    `INSERT OR IGNORE INTO dispositivo_local
       (device_id, empresa_id, nombre, plataforma, app_version)
     VALUES (?, ?, ?, ?, ?)`,
    deviceId,
    empresaId,
    'Este dispositivo',
    plataforma,
    '1.0.0'
  );
  await db.runAsync(
    `UPDATE dispositivo_local SET empresa_id = ? WHERE device_id = ?`,
    empresaId,
    deviceId
  );

  for (const entidad of ['productos', 'categorias', 'usuarios', 'settings']) {
    await db.runAsync(
      `INSERT OR IGNORE INTO sync_meta (entidad, server_seq) VALUES (?, 0)`,
      entidad
    );
  }
}

/**
 * Estructura v8: código de recuperación local de cada cuenta.
 * Solo se guarda su hash, igual que el PIN.
 */
export async function asegurarEstructuraV8(db: SQLiteDatabase): Promise<void> {
  await agregarColumnas(db, 'usuarios', [['codigo_recuperacion', 'TEXT']]);
}

/**
 * Estructura v9: costo unitario (congelado en cada línea de venta) y gastos
 * operativos. Ninguna columna se rellena con valores inventados.
 */
export async function asegurarEstructuraV9(db: SQLiteDatabase): Promise<void> {
  await agregarColumnas(db, 'productos', [['costo_unitario', 'REAL']]);
  await agregarColumnas(db, 'venta_items', [['costo_unitario', 'REAL']]);
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS gastos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      empresa_id TEXT NOT NULL,
      categoria TEXT NOT NULL CHECK (categoria IN ('transporte','servicios','salarios','alquiler','otros')),
      concepto TEXT NOT NULL,
      monto REAL NOT NULL,
      fecha TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_gastos_empresa_fecha ON gastos(empresa_id, fecha);
  `);
}

/**
 * Estructura v10: caja, cierre guiado y conteo físico. Todo aditivo; los
 * cierres anteriores conservan sus totales aunque no tengan los nuevos campos.
 */
export async function asegurarEstructuraV10(db: SQLiteDatabase): Promise<void> {
  await agregarColumnas(db, 'movimientos_caja', [
    ['version', 'INTEGER NOT NULL DEFAULT 1'],
  ]);
  await agregarColumnas(db, 'conteos_inventario', [
    ['version', 'INTEGER NOT NULL DEFAULT 1'],
  ]);
  await agregarColumnas(db, 'turnos_caja', [
    ['cerrado_por_usuario_id', 'INTEGER'],
    ['fondo_inicial', 'REAL NOT NULL DEFAULT 0'],
    ['efectivo_esperado', 'REAL NOT NULL DEFAULT 0'],
    ['observacion_diferencia', 'TEXT'],
  ]);
  await agregarColumnas(db, 'ventas', [
    ['reembolso_efectivo', 'REAL NOT NULL DEFAULT 0'],
    ['reembolso_digital', 'REAL NOT NULL DEFAULT 0'],
  ]);
  await agregarColumnas(db, 'movimientos_inventario', [
    ['turno_id', 'INTEGER'],
  ]);

  const definicionGastos = await db.getFirstAsync<{ sql: string }>(
    `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'gastos'`
  );
  if (definicionGastos && !definicionGastos.sql.includes("'electricidad'")) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS gastos_v10 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uuid TEXT NOT NULL UNIQUE,
        empresa_id TEXT NOT NULL,
        categoria TEXT NOT NULL CHECK (categoria IN ('transporte','servicios','salarios','electricidad','alquiler','otros')),
        concepto TEXT NOT NULL,
        monto REAL NOT NULL,
        fecha TEXT NOT NULL,
        forma_pago TEXT NOT NULL DEFAULT 'efectivo',
        movimiento_caja_id INTEGER,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO gastos_v10
        (id, uuid, empresa_id, categoria, concepto, monto, fecha, forma_pago,
         movimiento_caja_id, version, deleted_at, created_at, updated_at)
      SELECT id, uuid, empresa_id, categoria, concepto, monto, fecha, 'efectivo',
             NULL, version, deleted_at, created_at, updated_at
      FROM gastos;
      DROP TABLE gastos;
      ALTER TABLE gastos_v10 RENAME TO gastos;
    `);
  } else {
    await agregarColumnas(db, 'gastos', [
      ['forma_pago', "TEXT NOT NULL DEFAULT 'efectivo'"],
      ['movimiento_caja_id', 'INTEGER'],
    ]);
  }

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS movimientos_caja (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      empresa_id TEXT NOT NULL,
      turno_id INTEGER,
      usuario_id INTEGER,
      dispositivo_id TEXT,
      tipo TEXT NOT NULL CHECK (tipo IN ('entrada','retiro','gasto','otra_salida')),
      monto REAL NOT NULL,
      descripcion TEXT NOT NULL,
      gasto_id INTEGER,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_movimientos_caja_turno
      ON movimientos_caja(turno_id, deleted_at);
    CREATE TABLE IF NOT EXISTS conteos_inventario (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      empresa_id TEXT NOT NULL,
      turno_id INTEGER,
      producto_id INTEGER NOT NULL,
      cantidad_sistema REAL NOT NULL,
      cantidad_contada REAL NOT NULL,
      diferencia REAL NOT NULL,
      motivo TEXT,
      usuario_id INTEGER,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_conteos_inventario_turno
      ON conteos_inventario(turno_id, deleted_at);
    CREATE INDEX IF NOT EXISTS idx_gastos_empresa_fecha ON gastos(empresa_id, fecha);
  `);

  await db.runAsync(
    `UPDATE turnos_caja
        SET cerrado_por_usuario_id = usuario_id
      WHERE cierre IS NOT NULL AND cerrado_por_usuario_id IS NULL`
  );
}

/**
 * Estructura v12: compras de mercancía y su vínculo con los movimientos de
 * caja. `movimientos_caja` admite el tipo `compra` y la columna `compra_id`.
 */
export async function asegurarEstructuraV12(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS compras (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      empresa_id TEXT NOT NULL,
      usuario_id INTEGER,
      fecha TEXT NOT NULL,
      forma_pago TEXT NOT NULL CHECK (forma_pago IN ('efectivo','digital')),
      total REAL NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_compras_empresa_fecha ON compras(empresa_id, fecha);

    CREATE TABLE IF NOT EXISTS compra_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      empresa_id TEXT NOT NULL,
      compra_id INTEGER NOT NULL REFERENCES compras(id) ON DELETE CASCADE,
      producto_id INTEGER REFERENCES productos(id) ON DELETE SET NULL,
      nombre TEXT NOT NULL,
      cantidad INTEGER NOT NULL,
      costo_unitario REAL NOT NULL,
      costo_anterior REAL,
      subtotal REAL NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_compra_items_compra ON compra_items(compra_id);
  `);

  if (!(await existeTabla(db, 'movimientos_caja'))) {
    await db.execAsync(`
      CREATE TABLE movimientos_caja (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uuid TEXT NOT NULL UNIQUE,
        empresa_id TEXT NOT NULL,
        turno_id INTEGER,
        usuario_id INTEGER,
        dispositivo_id TEXT,
        tipo TEXT NOT NULL CHECK (tipo IN ('entrada','retiro','gasto','otra_salida','compra')),
        monto REAL NOT NULL,
        descripcion TEXT NOT NULL,
        gasto_id INTEGER,
        compra_id TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_movimientos_caja_turno
        ON movimientos_caja(turno_id, deleted_at);
    `);
    return;
  }

  const definicion = await db.getFirstAsync<{ sql: string }>(
    `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'movimientos_caja'`
  );
  const existentes = await columnasDeTabla(db, 'movimientos_caja');
  if (definicion?.sql.includes("'compra'")) {
    await agregarColumnas(db, 'movimientos_caja', [['compra_id', 'TEXT']]);
    return;
  }

  await db.execAsync(`PRAGMA foreign_keys = OFF`);
  try {
    await db.execAsync(`
      CREATE TABLE movimientos_caja_v12 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uuid TEXT NOT NULL UNIQUE,
        empresa_id TEXT NOT NULL,
        turno_id INTEGER,
        usuario_id INTEGER,
        dispositivo_id TEXT,
        tipo TEXT NOT NULL CHECK (tipo IN ('entrada','retiro','gasto','otra_salida','compra')),
        monto REAL NOT NULL,
        descripcion TEXT NOT NULL,
        gasto_id INTEGER,
        compra_id TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      INSERT INTO movimientos_caja_v12
        (id, uuid, empresa_id, turno_id, usuario_id, dispositivo_id, tipo, monto,
         descripcion, gasto_id, compra_id, version, created_at, updated_at, deleted_at)
      SELECT id, uuid, empresa_id, turno_id, usuario_id, dispositivo_id, tipo, monto,
             descripcion, gasto_id, ${existentes.has('compra_id') ? 'compra_id' : 'NULL'},
             version, created_at, updated_at, deleted_at
      FROM movimientos_caja;
      DROP TABLE movimientos_caja;
      ALTER TABLE movimientos_caja_v12 RENAME TO movimientos_caja;
      CREATE INDEX IF NOT EXISTS idx_movimientos_caja_turno
        ON movimientos_caja(turno_id, deleted_at);
    `);
  } finally {
    await db.execAsync(`PRAGMA foreign_keys = ON`);
  }
}

/**
 * Estructura v13: pago mixto en compras (parte en efectivo y parte por
 * transferencia) y agenda local de proveedores.
 */
export async function asegurarEstructuraV13(db: SQLiteDatabase): Promise<void> {
  if (!(await existeTabla(db, 'compras'))) {
    await asegurarEstructuraV12(db);
  }

  const definicion = await db.getFirstAsync<{ sql: string }>(
    `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'compras'`
  );
  await agregarColumnas(db, 'compras', [
    ['monto_efectivo', 'REAL NOT NULL DEFAULT 0'],
    ['monto_digital', 'REAL NOT NULL DEFAULT 0'],
    ['proveedor_id', 'INTEGER'],
    ['proveedor_nombre', 'TEXT'],
  ]);

  // Las compras anteriores al pago mixto solo registraban la forma simple.
  await db.runAsync(
    `UPDATE compras
        SET monto_efectivo = CASE WHEN forma_pago = 'efectivo' THEN total ELSE 0 END,
            monto_digital = CASE WHEN forma_pago = 'digital' THEN total ELSE 0 END
      WHERE monto_efectivo = 0 AND monto_digital = 0
        AND forma_pago IN ('efectivo', 'digital')`
  );

  if (
    definicion?.sql &&
    (!definicion.sql.includes("'mixto'") || !definicion.sql.includes('proveedor_nombre'))
  ) {
    await db.execAsync(`PRAGMA foreign_keys = OFF`);
    try {
      await db.execAsync(`
        CREATE TABLE compras_v13 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          uuid TEXT NOT NULL UNIQUE,
          empresa_id TEXT NOT NULL,
          usuario_id INTEGER,
          fecha TEXT NOT NULL,
          forma_pago TEXT NOT NULL CHECK (forma_pago IN ('efectivo','digital','mixto')),
          total REAL NOT NULL,
          monto_efectivo REAL NOT NULL DEFAULT 0,
          monto_digital REAL NOT NULL DEFAULT 0,
          proveedor_id INTEGER,
          proveedor_nombre TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT
        );
        INSERT INTO compras_v13
          (id, uuid, empresa_id, usuario_id, fecha, forma_pago, total,
           monto_efectivo, monto_digital, proveedor_id, proveedor_nombre,
           version, created_at, updated_at, deleted_at)
        SELECT id, uuid, empresa_id, usuario_id, fecha, forma_pago, total,
               monto_efectivo, monto_digital, proveedor_id, proveedor_nombre,
               version, created_at, updated_at, deleted_at
        FROM compras;
        DROP TABLE compras;
        ALTER TABLE compras_v13 RENAME TO compras;
        CREATE INDEX IF NOT EXISTS idx_compras_empresa_fecha ON compras(empresa_id, fecha);
      `);
    } finally {
      await db.execAsync(`PRAGMA foreign_keys = ON`);
    }
  }

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS proveedores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT NOT NULL UNIQUE,
      empresa_id TEXT NOT NULL,
      nombre TEXT NOT NULL,
      contacto TEXT,
      telefono TEXT,
      productos_frecuentes TEXT,
      dias_reposicion INTEGER CHECK (dias_reposicion IS NULL OR (dias_reposicion >= 1 AND dias_reposicion <= 365)),
      notas TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_proveedores_empresa
      ON proveedores(empresa_id, deleted_at);
  `);
}

const CATEGORIAS_DEMO: ReadonlyArray<{ nombre: string; color: string }> = [
  { nombre: 'Bebidas', color: '#0EA5E9' },
  { nombre: 'Comida', color: '#F59E0B' },
  { nombre: 'Dulces', color: '#EC4899' },
];

const PRODUCTOS_DEMO: ReadonlyArray<{
  nombre: string;
  categoria: string;
  precio: number;
  emoji: string;
  color: string;
  orden: number;
  stock: number;
  stockMinimo: number;
}> = [
  { nombre: 'Hamburguesa', categoria: 'Comida', precio: 200, emoji: '🍔', color: '#EF4444', orden: 1, stock: 50, stockMinimo: 5 },
  { nombre: 'Refresco', categoria: 'Bebidas', precio: 50, emoji: '🥤', color: '#0EA5E9', orden: 2, stock: 80, stockMinimo: 10 },
  { nombre: 'Papas Fritas', categoria: 'Comida', precio: 100, emoji: '🍟', color: '#F97316', orden: 3, stock: 60, stockMinimo: 5 },
  { nombre: 'Café', categoria: 'Bebidas', precio: 40, emoji: '☕', color: '#8B5CF6', orden: 4, stock: 40, stockMinimo: 10 },
  { nombre: 'Pizza', categoria: 'Comida', precio: 250, emoji: '🍕', color: '#F59E0B', orden: 5, stock: 12, stockMinimo: 5 },
  { nombre: 'Helado', categoria: 'Dulces', precio: 60, emoji: '🍦', color: '#EC4899', orden: 6, stock: 0, stockMinimo: 5 },
];

/**
 * Limpieza v11: retira el catálogo de demostración que las versiones
 * anteriores sembraban en instalaciones nuevas. Solo actúa cuando el catálogo
 * sigue exactamente como lo dejó el seed y el negocio no tiene actividad:
 * sin licencia, ventas, turnos, conteos ni movimientos distintos del inicial.
 */
export async function limpiarCatalogoDemo(db: SQLiteDatabase): Promise<void> {
  if (!(await existeTabla(db, 'settings'))) return;
  if ((await leerSettingDirecto(db, 'datos_iniciales')) !== '1') return;

  // Si el negocio ya se activó, el catálogo pudo llegar al servidor y un pull
  // lo restauraría. En ese caso no se toca nada desde la migración.
  if (await leerSettingDirecto(db, 'licencia_token')) return;
  if (!(await existeTabla(db, 'productos')) || !(await existeTabla(db, 'categorias'))) {
    return;
  }

  const licenciaLocal = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM licencia_local`
  );
  if ((licenciaLocal?.total ?? 0) > 0) return;

  const actividad = await db.getFirstAsync<{
    ventas: number;
    turnos: number;
    conteos: number;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM ventas) AS ventas,
       (SELECT COUNT(*) FROM turnos_caja) AS turnos,
       (SELECT COUNT(*) FROM conteos_inventario) AS conteos`
  );
  if (
    (actividad?.ventas ?? 0) > 0 ||
    (actividad?.turnos ?? 0) > 0 ||
    (actividad?.conteos ?? 0) > 0
  ) {
    return;
  }

  const categorias = await db.getAllAsync<{
    id: number;
    uuid: string | null;
    nombre: string;
    color: string;
    activo: number;
    deleted_at: string | null;
  }>(`SELECT id, uuid, nombre, color, activo, deleted_at FROM categorias`);
  if (categorias.length !== CATEGORIAS_DEMO.length) return;
  for (const esperada of CATEGORIAS_DEMO) {
    const fila = categorias.find((categoria) => categoria.nombre === esperada.nombre);
    if (
      !fila ||
      fila.color !== esperada.color ||
      fila.activo !== 1 ||
      fila.deleted_at
    ) {
      return;
    }
  }

  const productos = await db.getAllAsync<{
    id: number;
    uuid: string | null;
    nombre: string;
    precio: number;
    emoji: string;
    color: string;
    orden: number;
    activo: number;
    stock: number;
    stock_minimo: number;
    deleted_at: string | null;
    categoria: string | null;
  }>(
    `SELECT p.id, p.uuid, p.nombre, p.precio, p.emoji, p.color, p.orden,
            p.activo, p.stock, p.stock_minimo, p.deleted_at,
            c.nombre AS categoria
       FROM productos p
       LEFT JOIN categorias c ON c.id = p.categoria_id`
  );
  if (productos.length !== PRODUCTOS_DEMO.length) return;
  for (const esperado of PRODUCTOS_DEMO) {
    const fila = productos.find((producto) => producto.nombre === esperado.nombre);
    if (
      !fila ||
      fila.categoria !== esperado.categoria ||
      fila.precio !== esperado.precio ||
      fila.emoji !== esperado.emoji ||
      fila.color !== esperado.color ||
      fila.orden !== esperado.orden ||
      fila.stock !== esperado.stock ||
      fila.stock_minimo !== esperado.stockMinimo ||
      fila.activo !== 1 ||
      fila.deleted_at
    ) {
      return;
    }
  }

  const idsProductos = productos.map((producto) => producto.id);
  const idsCategorias = categorias.map((categoria) => categoria.id);
  const uuidsProductos = productos
    .map((producto) => producto.uuid)
    .filter((uuid): uuid is string => Boolean(uuid));
  const uuidsCategorias = categorias
    .map((categoria) => categoria.uuid)
    .filter((uuid): uuid is string => Boolean(uuid));

  const hayMovimientos = await existeTabla(db, 'movimientos_inventario');
  if (hayMovimientos) {
    const movimientos = await db.getAllAsync<{ producto_id: number; tipo: string }>(
      `SELECT producto_id, tipo FROM movimientos_inventario`
    );
    const idsEsperados = new Set(idsProductos);
    if (movimientos.length !== 5) return;
    for (const movimiento of movimientos) {
      if (movimiento.tipo !== 'inicial' || !idsEsperados.has(movimiento.producto_id)) {
        return;
      }
    }
  }

  const hayOutbox = await existeTabla(db, 'sync_outbox');
  const marcas = (cantidad: number) => Array.from({ length: cantidad }, () => '?').join(', ');
  const marcasProductos = marcas(idsProductos.length);
  const marcasCategorias = marcas(idsCategorias.length);

  await db.withTransactionAsync(async () => {
    if (hayOutbox) {
      if (uuidsProductos.length > 0) {
        await db.runAsync(
          `DELETE FROM sync_outbox
            WHERE tipo = 'producto_upsert'
              AND entidad_uuid IN (${marcas(uuidsProductos.length)})`,
          ...uuidsProductos
        );
      }
      if (uuidsCategorias.length > 0) {
        await db.runAsync(
          `DELETE FROM sync_outbox
            WHERE tipo = 'categoria_upsert'
              AND entidad_uuid IN (${marcas(uuidsCategorias.length)})`,
          ...uuidsCategorias
        );
      }
    }

    if (hayMovimientos) {
      await db.runAsync(
        `DELETE FROM movimientos_inventario WHERE producto_id IN (${marcasProductos})`,
        ...idsProductos
      );
    }

    await db.runAsync(
      `DELETE FROM productos WHERE id IN (${marcasProductos})`,
      ...idsProductos
    );
    await db.runAsync(
      `DELETE FROM categorias
        WHERE id IN (${marcasCategorias})
          AND NOT EXISTS (SELECT 1 FROM productos p WHERE p.categoria_id = categorias.id)`,
      ...idsCategorias
    );
    await db.runAsync(
      `DELETE FROM settings WHERE clave IN ('datos_iniciales', 'sync_snapshot_hecho')`
    );
  });
}

/**
 * Garantiza que todas las cuentas tengan un nombre de usuario único.
 * Se ejecuta al migrar bases antiguas y al restaurar un backup, de modo que
 * nadie se quede sin poder iniciar sesión.
 */
export async function asegurarUsernames(db: SQLiteDatabase): Promise<void> {
  const filas = await db.getAllAsync<{ id: number; nombre: string; usuario: string | null }>(
    `SELECT id, nombre, usuario FROM usuarios ORDER BY id ASC`
  );

  const usados = new Set<string>();
  const cambios = new Map<number, string>();
  const pendientes: typeof filas = [];

  // Los usuarios que ya tienen un nombre válido conservan el suyo (el primero
  // en caso de duplicados históricos). Los vacíos y duplicados se resuelven
  // después para que no roben el nombre a una cuenta existente.
  for (const fila of filas) {
    const actual = normalizarUsuario(fila.usuario ?? '');
    if (actual && !usados.has(actual)) {
      usados.add(actual);
      if (fila.usuario !== actual) cambios.set(fila.id, actual);
    } else {
      pendientes.push(fila);
    }
  }

  for (const fila of pendientes) {
    const actual = normalizarUsuario(fila.usuario ?? '');
    const base = actual || generarUsuarioDesdeNombre(fila.nombre);
    let candidato = base;
    let numero = 2;
    while (usados.has(candidato)) {
      const sufijo = String(numero++);
      candidato = `${base.slice(0, Math.max(1, 20 - sufijo.length))}${sufijo}`;
    }

    usados.add(candidato);
    cambios.set(fila.id, candidato);
  }

  for (const [id, usuario] of cambios) {
    await db.runAsync(`UPDATE usuarios SET usuario = ? WHERE id = ?`, usuario, id);
  }
}

export async function migrarBase(db: SQLiteDatabase) {
  const resultado = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version'
  );
  const versionActual = resultado?.user_version ?? 0;

  // Autocuración: bases creadas por versiones antiguas del bundle pueden estar
  // marcadas con user_version 2 pero carecer de las columnas de stock.
  // Se verifica la estructura real y se repara sin depender del número de versión.
  const tabla = await db.getFirstAsync<{ n: number }>(
    `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'productos'`
  );
  if (tabla && tabla.n > 0) {
    const columnas = await db.getAllAsync<{ name: string }>('PRAGMA table_info(productos)');
    const nombres = new Set(columnas.map((c) => c.name));
    const alteraciones: string[] = [];
    if (!nombres.has('stock')) {
      alteraciones.push('ALTER TABLE productos ADD COLUMN stock INTEGER NOT NULL DEFAULT 0');
    }
    if (!nombres.has('stock_minimo')) {
      alteraciones.push('ALTER TABLE productos ADD COLUMN stock_minimo INTEGER NOT NULL DEFAULT 5');
    }
    if (alteraciones.length > 0) {
      await db.execAsync(alteraciones.join(';'));
    }
  }

  await asegurarSinImagenesProducto(db);

  // Autocuración de las columnas de seguridad del PIN.
  const tablaUsuarios = await db.getFirstAsync<{ n: number }>(
    `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'usuarios'`
  );
  if (tablaUsuarios && tablaUsuarios.n > 0) {
    const columnas = await db.getAllAsync<{ name: string }>('PRAGMA table_info(usuarios)');
    const nombres = new Set(columnas.map((c) => c.name));
    const alteraciones: string[] = [];
    if (!nombres.has('intentos_fallidos')) {
      alteraciones.push('ALTER TABLE usuarios ADD COLUMN intentos_fallidos INTEGER NOT NULL DEFAULT 0');
    }
    if (!nombres.has('bloqueado_hasta')) {
      alteraciones.push('ALTER TABLE usuarios ADD COLUMN bloqueado_hasta TEXT');
    }
    if (!nombres.has('usuario')) {
      alteraciones.push(`ALTER TABLE usuarios ADD COLUMN usuario TEXT NOT NULL DEFAULT ''`);
    }
    if (!nombres.has('codigo_recuperacion')) {
      alteraciones.push('ALTER TABLE usuarios ADD COLUMN codigo_recuperacion TEXT');
    }
    if (alteraciones.length > 0) {
      await db.execAsync(alteraciones.join(';'));
    }

    // Rellena usuarios vacíos (bases antiguas o backups restaurados) antes de
    // crear el índice único.
    await asegurarUsernames(db);
    try {
      await db.execAsync(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_usuario
         ON usuarios(usuario COLLATE NOCASE)`
      );
    } catch {
      // Si una base muy antigua tuviera duplicados, el índice se creará al
      // corregir los usuarios desde Ajustes.
    }
  }

  if (versionActual >= DATABASE_VERSION) {
    await asegurarEstructuraV7(db);
    await asegurarEstructuraV8(db);
    await asegurarEstructuraV9(db);
    await asegurarEstructuraV10(db);
    await asegurarEstructuraV12(db);
    await asegurarEstructuraV13(db);
    return;
  }

  if (versionActual === 0) {
    await db.execAsync(`
      PRAGMA journal_mode = 'wal';
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS usuarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nombre TEXT NOT NULL,
        usuario TEXT NOT NULL DEFAULT '',
        rol TEXT NOT NULL DEFAULT 'dependiente' CHECK (rol IN ('admin','dependiente')),
        pin TEXT NOT NULL DEFAULT '',
        codigo_recuperacion TEXT,
        activo INTEGER NOT NULL DEFAULT 1,
        intentos_fallidos INTEGER NOT NULL DEFAULT 0,
        bloqueado_hasta TEXT
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_usuario
        ON usuarios(usuario COLLATE NOCASE);

      CREATE TABLE IF NOT EXISTS categorias (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nombre TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#E2E8F0',
        orden INTEGER NOT NULL DEFAULT 0,
        activo INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS productos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL,
        nombre TEXT NOT NULL,
        precio REAL NOT NULL DEFAULT 0,
        emoji TEXT NOT NULL DEFAULT '🍽️',
        color TEXT NOT NULL DEFAULT '#0EA5E9',
        orden INTEGER NOT NULL DEFAULT 0,
        activo INTEGER NOT NULL DEFAULT 1,
        stock INTEGER NOT NULL DEFAULT 0,
        stock_minimo INTEGER NOT NULL DEFAULT 5
      );

      CREATE TABLE IF NOT EXISTS turnos_caja (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
        cerrado_por_usuario_id INTEGER REFERENCES usuarios(id),
        apertura TEXT NOT NULL,
        cierre TEXT,
        ventas_count INTEGER NOT NULL DEFAULT 0,
        total_esperado REAL NOT NULL DEFAULT 0,
        desglose_json TEXT NOT NULL DEFAULT '{}',
        dinero_real REAL,
        diferencia REAL,
        estado TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto','cerrado'))
      );

      CREATE TABLE IF NOT EXISTS ventas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        numero INTEGER NOT NULL,
        turno_id INTEGER REFERENCES turnos_caja(id),
        usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
        fecha_iso TEXT NOT NULL,
        subtotal REAL NOT NULL,
        descuento_pct REAL NOT NULL DEFAULT 0,
        total REAL NOT NULL,
        forma_pago TEXT NOT NULL CHECK (forma_pago IN ('efectivo','transfermovil','enzona','transferencia','mixto')),
        monto_efectivo REAL NOT NULL DEFAULT 0,
        monto_digital REAL NOT NULL DEFAULT 0,
        anulada INTEGER NOT NULL DEFAULT 0,
        motivo_anulacion TEXT,
        anulada_por INTEGER REFERENCES usuarios(id),
        anulada_en TEXT
      );

      CREATE TABLE IF NOT EXISTS venta_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        venta_id INTEGER NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
        producto_id INTEGER REFERENCES productos(id) ON DELETE SET NULL,
        nombre TEXT NOT NULL,
        precio_unitario REAL NOT NULL,
        cantidad INTEGER NOT NULL,
        subtotal REAL NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        clave TEXT PRIMARY KEY,
        valor TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ventas_fecha ON ventas(fecha_iso);
      CREATE INDEX IF NOT EXISTS idx_ventas_turno ON ventas(turno_id);
      CREATE INDEX IF NOT EXISTS idx_venta_items_venta ON venta_items(venta_id);
    `);
  }

  if (versionActual < DATABASE_VERSION) {
    // v5: convertir los PIN en texto plano a hashes con sal.
    if (versionActual < 5) {
      const usuarios = await db.getAllAsync<{ id: number; pin: string }>(
        `SELECT id, pin FROM usuarios`
      );
      for (const u of usuarios) {
        if (!u.pin || esPinHasheado(u.pin)) continue;
        const hash = await crearPinHash(u.pin);
        await db.runAsync(`UPDATE usuarios SET pin = ? WHERE id = ?`, hash, u.id);
      }
    }

    await asegurarEstructuraV7(db);
    await asegurarEstructuraV8(db);
    await asegurarEstructuraV9(db);
    await asegurarEstructuraV10(db);
    await asegurarEstructuraV12(db);
    await asegurarEstructuraV13(db);
    await limpiarCatalogoDemo(db);
    await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
  }
}

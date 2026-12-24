import { describe, expect, it } from 'vitest';
import {
  asegurarEstructuraV13,
  asegurarUsernames,
  limpiarCatalogoDemo,
} from './migraciones';

interface CategoriaDemo {
  id: number;
  uuid: string;
  nombre: string;
  color: string;
  activo: number;
  deleted_at: string | null;
}

interface ProductoDemo {
  id: number;
  uuid: string;
  nombre: string;
  precio: number;
  emoji: string;
  color: string;
  orden: number;
  activo: number;
  stock: number;
  stock_minimo: number;
  deleted_at: string | null;
  categoria: string;
}

interface MovimientoDemo {
  producto_id: number;
  tipo: string;
}

const CATEGORIAS: CategoriaDemo[] = [
  { id: 1, uuid: 'cat-bebidas', nombre: 'Bebidas', color: '#0EA5E9', activo: 1, deleted_at: null },
  { id: 2, uuid: 'cat-comida', nombre: 'Comida', color: '#F59E0B', activo: 1, deleted_at: null },
  { id: 3, uuid: 'cat-dulces', nombre: 'Dulces', color: '#EC4899', activo: 1, deleted_at: null },
];

const PRODUCTOS: ProductoDemo[] = [
  { id: 1, uuid: 'prod-hamburguesa', nombre: 'Hamburguesa', categoria: 'Comida', precio: 200, emoji: '🍔', color: '#EF4444', orden: 1, activo: 1, stock: 50, stock_minimo: 5, deleted_at: null },
  { id: 2, uuid: 'prod-refresco', nombre: 'Refresco', categoria: 'Bebidas', precio: 50, emoji: '🥤', color: '#0EA5E9', orden: 2, activo: 1, stock: 80, stock_minimo: 10, deleted_at: null },
  { id: 3, uuid: 'prod-papas', nombre: 'Papas Fritas', categoria: 'Comida', precio: 100, emoji: '🍟', color: '#F97316', orden: 3, activo: 1, stock: 60, stock_minimo: 5, deleted_at: null },
  { id: 4, uuid: 'prod-cafe', nombre: 'Café', categoria: 'Bebidas', precio: 40, emoji: '☕', color: '#8B5CF6', orden: 4, activo: 1, stock: 40, stock_minimo: 10, deleted_at: null },
  { id: 5, uuid: 'prod-pizza', nombre: 'Pizza', categoria: 'Comida', precio: 250, emoji: '🍕', color: '#F59E0B', orden: 5, activo: 1, stock: 12, stock_minimo: 5, deleted_at: null },
  { id: 6, uuid: 'prod-helado', nombre: 'Helado', categoria: 'Dulces', precio: 60, emoji: '🍦', color: '#EC4899', orden: 6, activo: 1, stock: 0, stock_minimo: 5, deleted_at: null },
];

const MOVIMIENTOS: MovimientoDemo[] = [
  { producto_id: 1, tipo: 'inicial' },
  { producto_id: 2, tipo: 'inicial' },
  { producto_id: 3, tipo: 'inicial' },
  { producto_id: 4, tipo: 'inicial' },
  { producto_id: 5, tipo: 'inicial' },
];

interface OpcionesFake {
  marcador?: string | null;
  licenciaToken?: string;
  licenciaLocal?: number;
  ventas?: number;
  turnos?: number;
  conteos?: number;
  categorias?: CategoriaDemo[];
  productos?: ProductoDemo[];
  movimientos?: MovimientoDemo[];
}

function dbDemo(opciones: OpcionesFake = {}) {
  const sentencias: string[] = [];
  const settings = new Map<string, string>();
  if (opciones.marcador !== null) settings.set('datos_iniciales', opciones.marcador ?? '1');
  settings.set('licencia_token', opciones.licenciaToken ?? '');

  const tablas = new Set([
    'settings',
    'productos',
    'categorias',
    'licencia_local',
    'ventas',
    'turnos_caja',
    'conteos_inventario',
    'movimientos_inventario',
    'sync_outbox',
  ]);

  const db = {
    withTransactionAsync: async (fn: () => Promise<void>) => fn(),
    runAsync: async (sql: string, ...parametros: unknown[]) => {
      sentencias.push(`${sql} ${JSON.stringify(parametros)}`);
    },
    getFirstAsync: async (sql: string, ...parametros: unknown[]) => {
      if (sql.includes('sqlite_master')) {
        return { n: tablas.has(String(parametros[0])) ? 1 : 0 };
      }
      if (sql.includes('FROM settings WHERE clave')) {
        const clave = String(parametros[0]);
        return settings.has(clave) ? { valor: settings.get(clave) } : null;
      }
      if (sql.includes('FROM licencia_local')) {
        return { total: opciones.licenciaLocal ?? 0 };
      }
      if (sql.includes('AS ventas')) {
        return {
          ventas: opciones.ventas ?? 0,
          turnos: opciones.turnos ?? 0,
          conteos: opciones.conteos ?? 0,
        };
      }
      return null;
    },
    getAllAsync: async (sql: string) => {
      if (sql.includes('FROM categorias')) return opciones.categorias ?? CATEGORIAS;
      if (sql.includes('FROM productos p')) return opciones.productos ?? PRODUCTOS;
      if (sql.includes('FROM movimientos_inventario')) {
        return opciones.movimientos ?? MOVIMIENTOS;
      }
      return [];
    },
  };

  return { db: db as never, sentencias };
}

describe('asegurarUsernames', () => {
  it('renombra duplicados históricos y rellena vacíos sin repetir nombres', async () => {
    const filas = [
      { id: 1, nombre: 'Juan', usuario: 'juan' },
      { id: 2, nombre: 'Otro Juan', usuario: 'JUAN' },
      { id: 3, nombre: 'Ana', usuario: '' },
      { id: 4, nombre: 'Juan', usuario: null },
      { id: 5, nombre: 'Ana', usuario: null },
    ];
    const db = {
      getAllAsync: async (sql: string) => (sql.includes('FROM usuarios') ? filas : []),
      runAsync: async (sql: string, ...parametros: unknown[]) => {
        if (sql.includes('UPDATE usuarios SET usuario')) {
          const [usuario, id] = parametros;
          const fila = filas.find((item) => item.id === id);
          if (fila) fila.usuario = String(usuario);
        }
      },
    };

    await asegurarUsernames(db as never);

    expect(filas.map((fila) => fila.usuario)).toEqual([
      'juan',
      'juan2',
      'ana',
      'juan3',
      'ana2',
    ]);
    expect(new Set(filas.map((fila) => fila.usuario?.toLowerCase())).size).toBe(filas.length);
  });
});

describe('limpiarCatalogoDemo', () => {
  it('borra el catálogo demo intacto y sus operaciones pendientes', async () => {
    const { db, sentencias } = dbDemo();
    await limpiarCatalogoDemo(db);
    const todo = sentencias.join('\n');

    expect(todo).toContain('DELETE FROM sync_outbox');
    expect(todo).toContain('DELETE FROM movimientos_inventario');
    expect(todo).toContain('DELETE FROM productos');
    expect(todo).toContain('DELETE FROM categorias');
    expect(todo).toContain("'datos_iniciales', 'sync_snapshot_hecho'");
    expect(todo).not.toContain('DELETE FROM usuarios');
    expect(todo).not.toContain('DELETE FROM ventas');
  });

  it('no toca instalaciones nuevas sin el marcador del seed', async () => {
    const { db, sentencias } = dbDemo({ marcador: null });
    await limpiarCatalogoDemo(db);
    expect(sentencias).toHaveLength(0);
  });

  it('no toca un negocio ya activado', async () => {
    const { db, sentencias } = dbDemo({ licenciaToken: 'token-firmado' });
    await limpiarCatalogoDemo(db);
    expect(sentencias).toHaveLength(0);
  });

  it('no toca un catálogo que el usuario modificó', async () => {
    const productos = PRODUCTOS.map((producto) =>
      producto.nombre === 'Hamburguesa' ? { ...producto, precio: 250 } : producto
    );
    const { db, sentencias } = dbDemo({ productos });
    await limpiarCatalogoDemo(db);
    expect(sentencias).toHaveLength(0);
  });

  it('no toca un negocio con ventas o movimientos reales', async () => {
    const conVentas = dbDemo({ ventas: 1 });
    await limpiarCatalogoDemo(conVentas.db);
    expect(conVentas.sentencias).toHaveLength(0);

    const conAjuste = dbDemo({
      movimientos: [...MOVIMIENTOS, { producto_id: 1, tipo: 'ajuste' }],
    });
    await limpiarCatalogoDemo(conAjuste.db);
    expect(conAjuste.sentencias).toHaveLength(0);
  });
});

function dbV13(opciones: { sqlTabla: string; columnas: string[] }) {
  const ejecutados: string[] = [];
  const actualizados: string[] = [];
  const db = {
    getFirstAsync: async (sql: string) => {
      if (sql.includes('sqlite_master') && sql.includes('count(*)')) {
        return { n: 1 };
      }
      if (sql.includes('sqlite_master') && sql.includes('SELECT sql')) {
        return { sql: opciones.sqlTabla };
      }
      return null;
    },
    getAllAsync: async (sql: string) => {
      if (sql.includes('PRAGMA table_info')) {
        return opciones.columnas.map((name) => ({ name }));
      }
      return [];
    },
    execAsync: async (sql: string) => {
      ejecutados.push(sql);
    },
    runAsync: async (sql: string) => {
      actualizados.push(sql);
      return { lastInsertRowId: 0, changes: 1 };
    },
  };
  return { db: db as never, ejecutados, actualizados };
}

const SQL_COMPRAS_ANTIGUA = `CREATE TABLE compras (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  forma_pago TEXT NOT NULL CHECK (forma_pago IN ('efectivo','digital')),
  total REAL NOT NULL
)`;

const SQL_COMPRAS_V13 = `CREATE TABLE compras (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  forma_pago TEXT NOT NULL CHECK (forma_pago IN ('efectivo','digital','mixto')),
  total REAL NOT NULL,
  monto_efectivo REAL NOT NULL DEFAULT 0,
  monto_digital REAL NOT NULL DEFAULT 0,
  proveedor_id INTEGER,
  proveedor_nombre TEXT
)`;

const COLUMNAS_BASE = [
  'id',
  'uuid',
  'empresa_id',
  'usuario_id',
  'fecha',
  'forma_pago',
  'total',
  'version',
  'created_at',
  'updated_at',
  'deleted_at',
];

describe('asegurarEstructuraV13', () => {
  it('migra una tabla antigua: agrega columnas, reconstruye con mixto y crea proveedores', async () => {
    const { db, ejecutados, actualizados } = dbV13({
      sqlTabla: SQL_COMPRAS_ANTIGUA,
      columnas: COLUMNAS_BASE,
    });

    await asegurarEstructuraV13(db);

    const alter = ejecutados.find((sql) => sql.includes('ALTER TABLE "compras"')) ?? '';
    expect(alter).toContain('monto_efectivo REAL NOT NULL DEFAULT 0');
    expect(alter).toContain('monto_digital REAL NOT NULL DEFAULT 0');
    expect(alter).toContain('proveedor_id INTEGER');
    expect(alter).toContain('proveedor_nombre TEXT');

    expect(actualizados.join('\n')).toContain("forma_pago IN ('efectivo', 'digital')");

    const rebuild = ejecutados.find((sql) => sql.includes('CREATE TABLE compras_v13')) ?? '';
    expect(rebuild).toContain("CHECK (forma_pago IN ('efectivo','digital','mixto'))");
    expect(rebuild).toContain('proveedor_id INTEGER');
    expect(rebuild).toContain('proveedor_nombre TEXT');
    expect(rebuild).toContain(
      'SELECT id, uuid, empresa_id, usuario_id, fecha, forma_pago, total,'
    );
    expect(rebuild).toContain('monto_efectivo, monto_digital, proveedor_id, proveedor_nombre');

    const proveedores = ejecutados.find((sql) => sql.includes('CREATE TABLE IF NOT EXISTS proveedores')) ?? '';
    expect(proveedores).toContain('CREATE INDEX IF NOT EXISTS idx_proveedores_empresa');
  });

  it('no reconstruye si la tabla ya tiene mixto y las columnas de proveedor', async () => {
    const { db, ejecutados, actualizados } = dbV13({
      sqlTabla: SQL_COMPRAS_V13,
      columnas: [...COLUMNAS_BASE, 'monto_efectivo', 'monto_digital', 'proveedor_id', 'proveedor_nombre'],
    });

    await asegurarEstructuraV13(db);

    expect(ejecutados.some((sql) => sql.includes('ALTER TABLE "compras"'))).toBe(false);
    expect(ejecutados.some((sql) => sql.includes('CREATE TABLE compras_v13'))).toBe(false);
    expect(actualizados.length).toBeGreaterThan(0);
    expect(
      ejecutados.some((sql) => sql.includes('CREATE TABLE IF NOT EXISTS proveedores'))
    ).toBe(true);
  });

  it('reconstruye una base con mixto pero sin columnas de proveedor', async () => {
    const sqlSinProveedor = SQL_COMPRAS_V13.replace('proveedor_id INTEGER,', '').replace(
      'proveedor_nombre TEXT',
      ''
    );
    const { db, ejecutados } = dbV13({
      sqlTabla: sqlSinProveedor,
      columnas: [...COLUMNAS_BASE, 'monto_efectivo', 'monto_digital'],
    });

    await asegurarEstructuraV13(db);

    expect(
      ejecutados.some((sql) => sql.includes('ADD COLUMN proveedor_id INTEGER'))
    ).toBe(true);
    expect(
      ejecutados.some((sql) => sql.includes('ADD COLUMN proveedor_nombre TEXT'))
    ).toBe(true);
    expect(ejecutados.some((sql) => sql.includes('CREATE TABLE compras_v13'))).toBe(true);
  });
});

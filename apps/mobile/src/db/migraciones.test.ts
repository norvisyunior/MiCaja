import { describe, expect, it } from 'vitest';
import { limpiarCatalogoDemo } from './migraciones';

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

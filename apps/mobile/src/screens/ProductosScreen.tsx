import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { Categoria, Producto } from '../types';
import {
  actualizarProducto,
  crearProducto,
  eliminarProducto,
  listarCategorias,
  listarProductos,
} from '../db/repos/catalogo';
import { useAvisos } from '../store/avisos';
import { useSesion } from '../store/sesion';
import { useSync } from '../store/sync';
import { useTema } from '../store/tema';
import {
  Badge,
  Boton,
  Campo,
  Chip,
  ConfirmarModal,
  Encabezado,
  Hoja,
  ListaVacia,
  PaletaColores,
  Pantalla,
  Superficie,
  parsearMonto,
} from '../components/UI';
import { estadoStockProducto, esStockBajo } from '../utils/stock';
import { fuentes, radius, spacing, typography } from '../theme';

export default function ProductosScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation();
  const mostrarAviso = useAvisos((s) => s.mostrar);
  const usuario = useSesion((s) => s.usuario)!;
  const ultimaSync = useSync((s) => s.ultimaSync);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [categoriaSel, setCategoriaSel] = useState<number | 'todas' | 'bajos'>('todas');
  const [cargando, setCargando] = useState(true);

  const [form, setForm] = useState<{
    abierto: boolean;
    editar: Producto | null;
    nombre: string;
    precio: string;
    costo: string;
    emoji: string;
    color: string;
    categoriaId: number | null;
    activo: boolean;
    stock: string;
    stockMinimo: string;
  }>({
    abierto: false,
    editar: null,
    nombre: '',
    precio: '',
    costo: '',
    emoji: '🛍️',
    color: '#3F3FB0',
    categoriaId: null,
    activo: true,
    stock: '',
    stockMinimo: '5',
  });
  const [borrando, setBorrando] = useState<Producto | null>(null);

  const cargar = useCallback(async () => {
    const [p, c] = await Promise.all([listarProductos(db), listarCategorias(db)]);
    setProductos(p);
    setCategorias(c);
    setCargando(false);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      cargar().catch(() => setCargando(false));
    }, [cargar, ultimaSync])
  );

  const q = busqueda.trim().toLowerCase();
  const filtrados = productos.filter((p) => {
    if (q !== '' && !p.nombre.toLowerCase().includes(q)) return false;
    if (categoriaSel === 'todas') return true;
    if (categoriaSel === 'bajos') return p.activo && esStockBajo(p);
    return p.categoriaId === categoriaSel;
  });
  const productosConStockBajo = productos.filter((p) => p.activo && esStockBajo(p));

  function abrirForm(p: Producto | null) {
    setForm({
      abierto: true,
      editar: p,
      nombre: p?.nombre ?? '',
      precio: p ? String(p.precio) : '',
      costo: p?.costo != null ? String(p.costo) : '',
      emoji: p?.emoji ?? '🛍️',
      color: p?.color ?? '#3F3FB0',
      categoriaId: p?.categoriaId ?? null,
      activo: p?.activo ?? true,
      stock: p ? String(p.stock) : '',
      stockMinimo: p ? String(p.stockMinimo) : '5',
    });
  }

  async function guardar() {
    if (!form.nombre.trim()) {
      mostrarAviso('Falta el nombre', 'Escribe el nombre del producto.');
      return;
    }
    const precio = parsearMonto(form.precio);
    if (precio <= 0) {
      mostrarAviso('Precio inválido', 'El precio debe ser mayor que cero.');
      return;
    }
    const costo = form.costo.trim() === '' ? null : parsearMonto(form.costo);
    if (costo !== null && costo < 0) {
      mostrarAviso('Costo inválido', 'El costo unitario no puede ser negativo.');
      return;
    }
    const stock = parsearMonto(form.stock);
    const stockMinimo = parsearMonto(form.stockMinimo) || 5;
    if (stock < 0) {
      mostrarAviso('Stock inválido', 'El stock no puede ser negativo.');
      return;
    }
    const datos = {
      categoriaId: form.categoriaId,
      nombre: form.nombre.trim(),
      precio,
      costo,
      emoji: form.emoji.trim() || '🛍️',
      color: form.color,
      orden: form.editar?.orden ?? productos.length + 1,
      activo: form.activo,
      stock,
      stockMinimo,
    };
    if (form.editar) {
      await actualizarProducto(db, { ...datos, id: form.editar.id });
    } else {
      await crearProducto(db, datos);
    }
    setForm((f) => ({ ...f, abierto: false }));
    await cargar();
  }

  async function borrar() {
    if (!borrando) return;
    await eliminarProducto(db, borrando.id);
    setBorrando(null);
    await cargar();
  }

  if (cargando) {
    return (
      <Pantalla>
        <Encabezado titulo="Inventario" onAtras={() => navigation.goBack()} />
        <Superficie>
          <ListaVacia emoji="⏳" titulo="Cargando…" />
        </Superficie>
      </Pantalla>
    );
  }

  if (usuario.rol !== 'admin') {
    return (
      <Pantalla>
        <Encabezado titulo="Inventario" onAtras={() => navigation.goBack()} />
        <Superficie>
          <ListaVacia
            emoji="🔒"
            titulo="Acceso restringido"
            subtitulo="Solo el administrador puede administrar el inventario"
          />
        </Superficie>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado
        titulo="Inventario"
        subtitulo={`${productos.length} ${productos.length === 1 ? 'producto' : 'productos'}${
          productosConStockBajo.length > 0
            ? ` · ${productosConStockBajo.length} con stock bajo`
            : ''
        }`}
        onAtras={() => navigation.goBack()}
      />
      <Superficie>
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.md }}>
          <Campo valor={busqueda} onChange={setBusqueda} placeholder="Buscar producto…" icono="search" />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsFila}
          contentContainerStyle={styles.chips}
        >
          <Chip etiqueta="Todas" activo={categoriaSel === 'todas'} onPress={() => setCategoriaSel('todas')} />
          <Chip
            etiqueta={
              productosConStockBajo.length > 0
                ? `Stock bajo (${productosConStockBajo.length})`
                : 'Stock bajo'
            }
            icono="warning"
            color={colores.peligro}
            activo={categoriaSel === 'bajos'}
            onPress={() => setCategoriaSel(categoriaSel === 'bajos' ? 'todas' : 'bajos')}
          />
          {categorias.map((c) => (
            <Chip
              key={c.id}
              etiqueta={c.nombre}
              color={c.color}
              activo={categoriaSel === c.id}
              onPress={() => setCategoriaSel(c.id)}
            />
          ))}
        </ScrollView>

        <ScrollView
          style={styles.lista}
          contentContainerStyle={[styles.contenido, { paddingBottom: 112 }]}
        >
          {productosConStockBajo.length > 0 ? (
            <View
              style={[
                styles.alertaStock,
                { backgroundColor: colores.peligroSuave, borderColor: colores.peligro },
              ]}
            >
              <MaterialIcons name="warning" size={17} color={colores.peligro} />
              <Text style={[styles.alertaStockTexto, { color: colores.peligro }]}>
                {productosConStockBajo.length === 1
                  ? '1 producto necesita reposición'
                  : `${productosConStockBajo.length} productos necesitan reposición`}
              </Text>
            </View>
          ) : null}
          {filtrados.length === 0 ? (
            <ListaVacia
              emoji={categoriaSel === 'bajos' ? '✅' : '🧾'}
              titulo={
                categoriaSel === 'bajos' ? 'Sin productos con stock bajo' : 'Sin productos'
              }
              subtitulo={
                categoriaSel === 'bajos'
                  ? 'Todo el inventario está por encima del stock mínimo'
                  : 'Usa el botón para agregar el primero'
              }
            />
          ) : (
            filtrados.map((p, i) => {
              const estado = estadoStockProducto(p);
              const mostrarEstado = p.activo && estado !== 'normal';
              return (
                <Pressable
                  key={p.id}
                  onPress={() => abrirForm(p)}
                  style={({ pressed }) => [
                    styles.filaProducto,
                    { borderTopColor: colores.borde },
                    i === 0 && { borderTopWidth: 0 },
                    pressed && { backgroundColor: colores.superficieSuave },
                  ]}
                >
                  <View style={[styles.emojiMini, { backgroundColor: colores.superficieSuave }]}>
                    <Text style={{ fontSize: 24 }}>{p.emoji}</Text>
                  </View>
                  <View style={styles.productoTexto}>
                    <Text style={[styles.filaTitulo, { color: colores.texto }]} numberOfLines={1}>
                      {p.nombre}
                    </Text>
                    <View style={styles.filaStock}>
                      <Text style={[styles.filaSub, { color: colores.textoSuave }]} numberOfLines={1}>
                        Stock: {p.stock}
                      </Text>
                      {mostrarEstado ? (
                        <Badge
                          texto={estado === 'agotado' ? 'Agotado' : 'Stock bajo'}
                          color={colores.peligroSuave}
                          colorTexto={colores.peligro}
                          icono={estado === 'agotado' ? 'block' : 'warning'}
                        />
                      ) : null}
                    </View>
                  </View>
                  <View style={styles.accionesProducto}>
                    <Pressable
                      onPress={() => setBorrando(p)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Eliminar ${p.nombre}`}
                      style={({ pressed }) => [
                        styles.accionIcono,
                        { backgroundColor: colores.peligroSuave },
                        pressed && { opacity: 0.6 },
                      ]}
                    >
                      <MaterialIcons name="delete-outline" size={17} color={colores.peligro} />
                    </Pressable>
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>

        <View style={[styles.barraInferior, { backgroundColor: colores.superficie, borderTopColor: colores.borde }]}>
          <Boton
            titulo="Agregar producto"
            icono="add"
            tamanio="lg"
            onPress={() => abrirForm(null)}
          />
        </View>
      </Superficie>

      <Hoja
        visible={form.abierto}
        onCerrar={() => setForm((f) => ({ ...f, abierto: false }))}
        titulo={form.editar ? 'Editar producto' : 'Nuevo producto'}
        pie={
          <Boton
            titulo={form.editar ? 'Guardar cambios' : 'Agregar producto'}
            tamanio="lg"
            onPress={guardar}
          />
        }
      >
        <Campo
          etiqueta="Nombre"
          valor={form.nombre}
          onChange={(t) => setForm((f) => ({ ...f, nombre: t }))}
          placeholder="Ej.: Café con leche"
          icono="inventory-2"
        />
        <Campo
          etiqueta="Precio"
          valor={form.precio}
          onChange={(t) => setForm((f) => ({ ...f, precio: t }))}
          teclado="numeric"
          placeholder="0.00"
          icono="payments"
        />
        <Campo
          etiqueta="Costo unitario (opcional)"
          valor={form.costo}
          onChange={(t) => setForm((f) => ({ ...f, costo: t }))}
          teclado="numeric"
          placeholder="Sin costo registrado"
          icono="local-offer"
        />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Campo
              etiqueta="Stock disponible"
              valor={form.stock}
              onChange={(t) => setForm((f) => ({ ...f, stock: t.replace(/\D/g, '').slice(0, 5) }))}
              teclado="numeric"
              placeholder="0"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Campo
              etiqueta="Stock mínimo"
              valor={form.stockMinimo}
              onChange={(t) => setForm((f) => ({ ...f, stockMinimo: t.replace(/\D/g, '').slice(0, 5) }))}
              teclado="numeric"
              placeholder="5"
            />
          </View>
        </View>
        <Campo
          etiqueta="Emoji"
          valor={form.emoji}
          onChange={(t) => setForm((f) => ({ ...f, emoji: t }))}
          placeholder="🍕"
        />
        <Text style={[styles.formEtiqueta, { color: colores.textoSuave }]}>Color</Text>
        <PaletaColores seleccion={form.color} onSeleccion={(c) => setForm((f) => ({ ...f, color: c }))} />
        <Text style={[styles.formEtiqueta, { color: colores.textoSuave }]}>Categoría</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm }}>
          <Chip
            etiqueta="Sin categoría"
            activo={form.categoriaId === null}
            onPress={() => setForm((f) => ({ ...f, categoriaId: null }))}
          />
          {categorias.map((c) => (
            <Chip
              key={c.id}
              etiqueta={c.nombre}
              color={c.color}
              activo={form.categoriaId === c.id}
              onPress={() => setForm((f) => ({ ...f, categoriaId: c.id }))}
            />
          ))}
        </View>
        <View style={styles.switchFila}>
          <Text style={[styles.formEtiqueta, { color: colores.textoSuave }]}>Producto activo</Text>
          <Switch
            value={form.activo}
            onValueChange={(v) => setForm((f) => ({ ...f, activo: v }))}
            trackColor={{ true: colores.primario, false: colores.borde }}
          />
        </View>
      </Hoja>

      <ConfirmarModal
        visible={!!borrando}
        onCerrar={() => setBorrando(null)}
        onConfirmar={borrar}
        titulo="Eliminar producto"
        mensaje={`¿Eliminar "${borrando?.nombre}"? Esta acción no se puede deshacer.`}
        textoConfirmar="Eliminar"
        peligro
      />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  chipsFila: { flexGrow: 0, flexShrink: 0 },
  chips: {
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  lista: { flex: 1 },
  contenido: { paddingHorizontal: spacing.md },
  filaProducto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  productoTexto: { flex: 1, minWidth: 0 },
  emojiMini: {
    width: 50,
    height: 50,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  accionesProducto: {
    alignItems: 'center',
    gap: 4,
  },
  accionIcono: {
    width: 30,
    height: 30,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filaTitulo: { fontSize: typography.cuerpo, fontFamily: fuentes.semibold },
  filaStock: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 3,
  },
  filaSub: { fontSize: typography.cuerpoChico, fontFamily: fuentes.regular },
  alertaStock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  alertaStockTexto: {
    flex: 1,
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    lineHeight: 18,
  },
  precioTexto: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.bold,
    fontVariant: ['tabular-nums'],
  },
  barraInferior: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
  },
  formEtiqueta: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    marginBottom: spacing.sm,
    marginTop: spacing.sm,
  },
  switchFila: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
  },
});

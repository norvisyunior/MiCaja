import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listarCategorias, listarProductosActivos } from '../db/repos/catalogo';
import { obtenerSettings } from '../db/repos/settings';
import type { Categoria, Producto, Settings } from '../types';
import { useAvisos } from '../store/avisos';
import {
  cantidadTotalBorrador,
  totalBorrador,
  useCompraBorrador,
} from '../store/compraBorrador';
import { useTema } from '../store/tema';
import {
  Boton,
  Campo,
  Chip,
  Encabezado,
  EstadoCarga,
  ListaVacia,
  Pantalla,
  Superficie,
} from '../components/UI';
import { PasosCompra } from '../components/ComprasUI';
import { fuentes, radius, sombraTarjeta, spacing, typography } from '../theme';
import { formatearDinero } from '../utils/fechas';
import { subtotalLineaCompra } from '../utils/compra';
import type { ParamListRaiz } from '../navigation';

function FilaProducto({
  producto,
  cantidad,
  onAgregar,
}: {
  producto: Producto;
  cantidad: number;
  onAgregar: () => void;
}) {
  const { colores } = useTema();
  const pulso = useRef(new Animated.Value(1)).current;
  const anterior = useRef(cantidad);

  useEffect(() => {
    if (cantidad > anterior.current) {
      pulso.setValue(0.55);
      Animated.spring(pulso, {
        toValue: 1,
        useNativeDriver: true,
        speed: 18,
        bounciness: 9,
      }).start();
    }
    anterior.current = cantidad;
  }, [cantidad, pulso]);

  const sinStock = producto.stock <= 0;

  return (
    <View
      style={[
        styles.producto,
        {
          backgroundColor: colores.superficie,
          borderColor: colores.borde,
          ...sombraTarjeta(colores),
        },
      ]}
    >
      <View style={[styles.productoEmoji, { backgroundColor: colores.superficieSuave }]}>
        <Text style={styles.productoEmojiTexto}>{producto.emoji || '📦'}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={[styles.productoNombre, { color: colores.texto }]}
          numberOfLines={1}
        >
          {producto.nombre}
        </Text>
        <View style={styles.productoMeta}>
          <MaterialIcons
            name={sinStock ? 'remove-shopping-cart' : 'inventory-2'}
            size={13}
            color={sinStock ? colores.peligro : colores.textoSuave}
          />
          <Text
            style={[
              styles.productoStock,
              { color: sinStock ? colores.peligro : colores.textoSuave },
            ]}
          >
            Existencia: {producto.stock}
          </Text>
        </View>
      </View>
      {cantidad > 0 ? (
        <Animated.View
          style={[
            styles.cantidadBadge,
            {
              backgroundColor: colores.primarioSuave,
              transform: [{ scale: pulso }],
            },
          ]}
        >
          <Text style={[styles.cantidadBadgeTexto, { color: colores.primario }]}>
            ×{cantidad}
          </Text>
        </Animated.View>
      ) : null}
      <Pressable
        onPress={onAgregar}
        accessibilityRole="button"
        accessibilityLabel={`Agregar ${producto.nombre}`}
        hitSlop={6}
        style={({ pressed }) => [
          styles.agregarBtn,
          {
            backgroundColor: colores.primario,
            opacity: pressed ? 0.82 : 1,
            transform: [{ scale: pressed ? 0.9 : 1 }],
          },
        ]}
      >
        <MaterialIcons name="add" size={20} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

export default function ComprasNuevaScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz>>();
  const insets = useSafeAreaInsets();
  const mostrarAviso = useAvisos((s) => s.mostrar);

  const lineas = useCompraBorrador((s) => s.lineas);
  const agregar = useCompraBorrador((s) => s.agregar);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [categoriaSel, setCategoriaSel] = useState<number | 'todas'>('todas');
  const [expandido, setExpandido] = useState(false);

  const aparicion = useRef(new Animated.Value(0)).current;
  const expansion = useRef(new Animated.Value(0)).current;

  const cargar = useCallback(async () => {
    try {
      const [prods, cats, conf] = await Promise.all([
        listarProductosActivos(db),
        listarCategorias(db),
        obtenerSettings(db),
      ]);
      setProductos(prods);
      setCategorias(cats.filter((c) => c.activo));
      setSettings(conf);
    } catch {
      mostrarAviso('Error', 'No se pudieron cargar los productos.');
    } finally {
      setCargando(false);
    }
  }, [db, mostrarAviso]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar])
  );

  useEffect(() => {
    if (cargando) return;
    aparicion.setValue(0);
    Animated.timing(aparicion, {
      toValue: 1,
      duration: 280,
      useNativeDriver: true,
    }).start();
  }, [aparicion, cargando]);

  useEffect(() => {
    Animated.timing(expansion, {
      toValue: expandido && lineas.length > 0 ? 1 : 0,
      duration: 220,
      useNativeDriver: false,
    }).start();
  }, [expandido, lineas.length, expansion]);

  useEffect(() => {
    if (lineas.length === 0 && expandido) setExpandido(false);
  }, [lineas.length, expandido]);

  const simbolo = settings?.simboloMoneda ?? '$';

  const cantidades = useMemo(() => {
    const mapa = new Map<number, number>();
    for (const linea of lineas) mapa.set(linea.productoId, linea.cantidad);
    return mapa;
  }, [lineas]);

  const total = useMemo(() => totalBorrador(lineas), [lineas]);
  const cantidadTotal = useMemo(() => cantidadTotalBorrador(lineas), [lineas]);

  const productosFiltrados = useMemo(() => {
    const consulta = busqueda.trim().toLowerCase();
    return productos.filter((producto) => {
      const coincideTexto =
        consulta === '' || producto.nombre.toLowerCase().includes(consulta);
      const coincideCategoria =
        categoriaSel === 'todas' || producto.categoriaId === categoriaSel;
      return coincideTexto && coincideCategoria;
    });
  }, [productos, busqueda, categoriaSel]);

  if (cargando && !settings) {
    return (
      <Pantalla>
        <Encabezado titulo="Nueva compra" onAtras={() => navigation.goBack()} />
        <Superficie>
          <PasosCompra paso={1} />
          <EstadoCarga />
        </Superficie>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado titulo="Nueva compra" onAtras={() => navigation.goBack()} />
      <Superficie>
        <PasosCompra paso={1} />
        <Animated.View style={{ flex: 1, opacity: aparicion }}>
          <ScrollView
            contentContainerStyle={[
              styles.contenido,
              { paddingBottom: expandido ? 360 : 196 },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Campo
              valor={busqueda}
              onChange={setBusqueda}
              placeholder="Buscar producto..."
              icono="search"
              autoCapitalize="none"
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              <Chip
                etiqueta="Todas"
                activo={categoriaSel === 'todas'}
                onPress={() => setCategoriaSel('todas')}
              />
              {categorias.map((categoria) => (
                <Chip
                  key={categoria.id}
                  etiqueta={categoria.nombre}
                  activo={categoriaSel === categoria.id}
                  onPress={() => setCategoriaSel(categoria.id)}
                />
              ))}
            </ScrollView>

            {productosFiltrados.length === 0 ? (
              <View
                style={[
                  styles.vacioCaja,
                  { backgroundColor: colores.superficie, borderColor: colores.borde },
                ]}
              >
                <ListaVacia
                  emoji="🔍"
                  titulo="Sin resultados"
                  subtitulo="Prueba con otro nombre o cambia la categoría."
                />
              </View>
            ) : (
              <View style={{ gap: spacing.sm }}>
                {productosFiltrados.map((producto) => (
                  <FilaProducto
                    key={producto.id}
                    producto={producto}
                    cantidad={cantidades.get(producto.id) ?? 0}
                    onAgregar={() => agregar(producto)}
                  />
                ))}
              </View>
            )}
          </ScrollView>
        </Animated.View>

        <View
          style={[
            styles.panel,
            {
              backgroundColor: colores.superficie,
              borderColor: colores.borde,
              paddingBottom: Math.max(insets.bottom, spacing.sm) + spacing.sm,
            },
          ]}
        >
          <Pressable
            onPress={() => lineas.length > 0 && setExpandido((v) => !v)}
            disabled={lineas.length === 0}
            accessibilityRole="button"
            accessibilityLabel="Ver productos seleccionados"
            accessibilityState={{ expanded: expandido }}
            style={styles.panelResumen}
          >
            <View style={[styles.panelIcono, { backgroundColor: colores.primarioSuave }]}>
              <MaterialIcons name="shopping-basket" size={20} color={colores.primario} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.panelTitulo, { color: colores.texto }]} numberOfLines={1}>
                {cantidadTotal > 0
                  ? `${cantidadTotal} ${cantidadTotal === 1 ? 'producto' : 'productos'}`
                  : 'Sin productos seleccionados'}
              </Text>
              <Text style={[styles.panelTotal, { color: colores.primario }]} numberOfLines={1}>
                {formatearDinero(total, simbolo)}
              </Text>
            </View>
            {lineas.length > 0 ? (
              <Animated.View
                style={{
                  transform: [
                    {
                      rotate: expansion.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0deg', '180deg'],
                      }),
                    },
                  ],
                }}
              >
                <MaterialIcons name="keyboard-arrow-up" size={24} color={colores.textoSuave} />
              </Animated.View>
            ) : null}
          </Pressable>

          <Animated.View
            style={{
              maxHeight: expansion.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 172],
              }),
              opacity: expansion,
              overflow: 'hidden',
            }}
          >
            <ScrollView
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.panelLista}
            >
              {lineas.map((linea) => {
                const subtotal = subtotalLineaCompra(linea.cantidad, linea.costo);
                return (
                  <View key={linea.productoId} style={styles.panelLinea}>
                    <Text style={styles.panelLineaEmoji}>{linea.emoji || '📦'}</Text>
                    <Text
                      style={[styles.panelLineaNombre, { color: colores.texto }]}
                      numberOfLines={1}
                    >
                      {linea.nombre}
                    </Text>
                    <Text style={[styles.panelLineaCant, { color: colores.textoSuave }]}>
                      ×{linea.cantidad}
                    </Text>
                    <Text
                      style={[
                        styles.panelLineaSubtotal,
                        { color: subtotal === null ? colores.peligro : colores.texto },
                      ]}
                    >
                      {subtotal === null ? 'Falta costo' : formatearDinero(subtotal, simbolo)}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
          </Animated.View>

          <Boton
            titulo="Continuar"
            icono="arrow-forward"
            tamanio="lg"
            bloqueado={lineas.length === 0}
            onPress={() => navigation.navigate('ComprasDetalle')}
          />
        </View>
      </Superficie>
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  contenido: {
    padding: spacing.md,
    gap: spacing.sm,
    paddingBottom: 196,
  },
  chips: { gap: spacing.xs + 2, paddingVertical: 2 },
  vacioCaja: {
    borderWidth: 1,
    borderRadius: radius.tarjeta,
    overflow: 'hidden',
  },

  producto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    borderWidth: 1,
    borderRadius: radius.tarjeta,
    padding: spacing.sm + 2,
  },
  productoEmoji: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productoEmojiTexto: { fontSize: 24 },
  productoNombre: {
    fontSize: typography.cuerpoChico + 0.5,
    fontFamily: fuentes.semibold,
    letterSpacing: -0.1,
  },
  productoMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  productoStock: {
    fontSize: 11,
    fontFamily: fuentes.medium,
  },
  cantidadBadge: {
    minWidth: 32,
    height: 26,
    paddingHorizontal: 6,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cantidadBadgeTexto: {
    fontSize: 11,
    fontFamily: fuentes.semibold,
    fontVariant: ['tabular-nums'],
  },
  agregarBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },

  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
    elevation: 10,
  },
  panelResumen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  panelIcono: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelTitulo: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.medium,
  },
  panelTotal: {
    fontSize: typography.subtitulo,
    fontFamily: fuentes.display,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  panelLista: {
    gap: 6,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  panelLinea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  panelLineaEmoji: { fontSize: 16, width: 22, textAlign: 'center' },
  panelLineaNombre: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontFamily: fuentes.medium,
  },
  panelLineaCant: {
    fontSize: 11,
    fontFamily: fuentes.medium,
    fontVariant: ['tabular-nums'],
  },
  panelLineaSubtotal: {
    minWidth: 74,
    textAlign: 'right',
    fontSize: 11,
    fontFamily: fuentes.semibold,
    fontVariant: ['tabular-nums'],
  },
});

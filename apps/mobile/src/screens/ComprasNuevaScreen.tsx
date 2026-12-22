import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
  Hoja,
  ListaVacia,
  Pantalla,
  Superficie,
} from '../components/UI';
import { PasosCompra } from '../components/ComprasUI';
import { fuentes, radius, sombraTarjeta, spacing, typography } from '../theme';
import { formatearDinero } from '../utils/fechas';
import {
  MAX_CANTIDAD_COMPRA,
  parsearCantidadCompra,
  subtotalLineaCompra,
} from '../utils/compra';
import type { ParamListRaiz } from '../navigation';

function FilaProducto({
  producto,
  cantidad,
  onElegir,
}: {
  producto: Producto;
  cantidad: number;
  onElegir: () => void;
}) {
  const { colores } = useTema();
  const pulso = useRef(new Animated.Value(1)).current;
  const anterior = useRef(cantidad);

  useEffect(() => {
    if (cantidad > 0 && cantidad !== anterior.current) {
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
  const seleccionado = cantidad > 0;

  return (
    <Pressable
      onPress={onElegir}
      accessibilityRole="button"
      accessibilityLabel={`Elegir cantidad de ${producto.nombre}`}
      accessibilityHint="Abre el selector para escribir cuántas unidades comprar"
      style={({ pressed }) => [
        styles.producto,
        {
          backgroundColor: colores.superficie,
          borderColor: seleccionado ? colores.primario + '55' : colores.borde,
          opacity: pressed ? 0.86 : 1,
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
      {seleccionado ? (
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
      <View
        style={[
          styles.agregarBtn,
          { backgroundColor: seleccionado ? colores.primarioSuave : colores.primario },
        ]}
      >
        <MaterialIcons
          name={seleccionado ? 'edit' : 'add'}
          size={seleccionado ? 17 : 20}
          color={seleccionado ? colores.primario : '#FFFFFF'}
        />
      </View>
    </Pressable>
  );
}

export default function ComprasNuevaScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz>>();
  const insets = useSafeAreaInsets();
  const mostrarAviso = useAvisos((s) => s.mostrar);

  const lineas = useCompraBorrador((s) => s.lineas);
  const fijarCantidad = useCompraBorrador((s) => s.fijarCantidad);
  const quitar = useCompraBorrador((s) => s.quitar);

  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [categoriaSel, setCategoriaSel] = useState<number | 'todas'>('todas');
  const [expandido, setExpandido] = useState(false);
  const [productoSelector, setProductoSelector] = useState<Producto | null>(null);
  const [cantidadTexto, setCantidadTexto] = useState('1');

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

  const cantidadActualSelector = productoSelector
    ? (cantidades.get(productoSelector.id) ?? 0)
    : 0;
  const cantidadNumero = useMemo(
    () => parsearCantidadCompra(cantidadTexto),
    [cantidadTexto]
  );
  const cantidadValida = cantidadNumero !== null;
  const cantidadInvalidaVisible = cantidadTexto.length > 0 && !cantidadValida;

  function abrirSelector(producto: Producto) {
    const actual = cantidades.get(producto.id) ?? 0;
    setCantidadTexto(String(actual > 0 ? actual : 1));
    setProductoSelector(producto);
  }

  function cerrarSelector() {
    Keyboard.dismiss();
    setProductoSelector(null);
  }

  function cambiarCantidad(texto: string) {
    setCantidadTexto(texto.replace(/\D/g, '').slice(0, 7));
  }

  function ajustarCantidad(delta: number) {
    const actual = cantidadNumero ?? 0;
    const nueva = Math.min(
      MAX_CANTIDAD_COMPRA,
      Math.max(1, actual + delta)
    );
    setCantidadTexto(String(nueva));
  }

  function guardarCantidad() {
    if (!productoSelector || cantidadNumero === null) return;
    fijarCantidad(productoSelector, cantidadNumero);
    cerrarSelector();
  }

  function quitarDelSelector() {
    if (!productoSelector) return;
    quitar(productoSelector.id);
    cerrarSelector();
  }

  function abrirSelectorPorId(productoId: number) {
    const producto = productos.find((p) => p.id === productoId);
    if (producto) abrirSelector(producto);
  }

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
                    onElegir={() => abrirSelector(producto)}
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

      <Hoja
        visible={productoSelector !== null}
        onCerrar={cerrarSelector}
        titulo="Elegir cantidad"
        subtitulo={
          productoSelector
            ? `${productoSelector.nombre} · existencia ${productoSelector.stock}`
            : undefined
        }
        pie={
          productoSelector ? (
            <View style={styles.selectorPie}>
              {cantidadActualSelector > 0 ? (
                <Boton
                  titulo="Quitar"
                  icono="delete-outline"
                  variante="peligro"
                  tamanio="lg"
                  onPress={quitarDelSelector}
                  estilo={{ flex: 1 }}
                />
              ) : null}
              <Boton
                titulo={cantidadActualSelector > 0 ? 'Guardar' : 'Agregar a la compra'}
                icono={cantidadActualSelector > 0 ? 'check' : 'add-shopping-cart'}
                tamanio="lg"
                bloqueado={!cantidadValida}
                onPress={guardarCantidad}
                estilo={{ flex: cantidadActualSelector > 0 ? 1.35 : 1 }}
              />
            </View>
          ) : null
        }
      >
        {productoSelector ? (
          <>
            <View
              style={[
                styles.selectorProducto,
                {
                  backgroundColor: colores.superficie,
                  borderColor: colores.borde,
                },
              ]}
            >
              <View
                style={[styles.selectorEmoji, { backgroundColor: colores.superficieSuave }]}
              >
                <Text style={styles.selectorEmojiTexto}>
                  {productoSelector.emoji || '📦'}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[styles.selectorNombre, { color: colores.texto }]}
                  numberOfLines={1}
                >
                  {productoSelector.nombre}
                </Text>
                <Text
                  style={[styles.selectorMeta, { color: colores.textoSuave }]}
                  numberOfLines={1}
                >
                  Existencia actual: {productoSelector.stock}
                </Text>
              </View>
              {cantidadActualSelector > 0 ? (
                <View
                  style={[
                    styles.selectorEnCompra,
                    { backgroundColor: colores.primarioSuave },
                  ]}
                >
                  <Text
                    style={[styles.selectorEnCompraTexto, { color: colores.primario }]}
                  >
                    En compra ×{cantidadActualSelector}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={[styles.selectorEtiqueta, { color: colores.textoSuave }]}>
              Cantidad a comprar
            </Text>
            <View
              style={[
                styles.selectorControl,
                {
                  backgroundColor: colores.superficie,
                  borderColor: cantidadInvalidaVisible ? colores.peligro : colores.borde,
                },
              ]}
            >
              <Pressable
                onPress={() => ajustarCantidad(-1)}
                disabled={cantidadNumero !== null && cantidadNumero <= 1}
                accessibilityRole="button"
                accessibilityLabel="Disminuir cantidad"
                hitSlop={4}
                style={({ pressed }) => [
                  styles.selectorPaso,
                  {
                    backgroundColor: colores.superficieSuave,
                    opacity:
                      cantidadNumero !== null && cantidadNumero <= 1
                        ? 0.35
                        : pressed
                          ? 0.6
                          : 1,
                  },
                ]}
              >
                <MaterialIcons name="remove" size={24} color={colores.texto} />
              </Pressable>
              <TextInput
                value={cantidadTexto}
                onChangeText={cambiarCantidad}
                keyboardType="number-pad"
                maxLength={7}
                autoFocus
                selectTextOnFocus
                placeholder="0"
                placeholderTextColor={colores.textoSuave}
                accessibilityLabel="Cantidad"
                underlineColorAndroid="transparent"
                cursorColor={colores.primario}
                selectionColor={colores.primario}
                style={[styles.selectorInput, { color: colores.texto }]}
              />
              <Pressable
                onPress={() => ajustarCantidad(1)}
                disabled={cantidadNumero !== null && cantidadNumero >= MAX_CANTIDAD_COMPRA}
                accessibilityRole="button"
                accessibilityLabel="Aumentar cantidad"
                hitSlop={4}
                style={({ pressed }) => [
                  styles.selectorPaso,
                  {
                    backgroundColor: colores.primarioSuave,
                    opacity:
                      cantidadNumero !== null && cantidadNumero >= MAX_CANTIDAD_COMPRA
                        ? 0.35
                        : pressed
                          ? 0.6
                          : 1,
                  },
                ]}
              >
                <MaterialIcons name="add" size={24} color={colores.primario} />
              </Pressable>
            </View>

            {cantidadInvalidaVisible ? (
              <Text style={[styles.selectorAyuda, { color: colores.peligro }]}>
                Escribe una cantidad entera entre 1 y 1,000,000.
              </Text>
            ) : (
              <Text style={[styles.selectorAyuda, { color: colores.textoSuave }]}>
                Escribe la cantidad directamente o ajústala con − y +.
              </Text>
            )}

            {cantidadNumero !== null ? (
              <View
                style={[styles.selectorResumen, { backgroundColor: colores.superficieSuave }]}
              >
                <View style={styles.selectorResumenFila}>
                  <Text
                    style={[styles.selectorResumenEtiqueta, { color: colores.textoSuave }]}
                  >
                    Unidades a comprar
                  </Text>
                  <Text style={[styles.selectorResumenValor, { color: colores.primario }]}>
                    ×{cantidadNumero}
                  </Text>
                </View>
                <View
                  style={[
                    styles.selectorResumenFila,
                    styles.selectorResumenSeparador,
                    { borderTopColor: colores.borde },
                  ]}
                >
                  <Text
                    style={[styles.selectorResumenEtiqueta, { color: colores.textoSuave }]}
                  >
                    Existencia después de la compra
                  </Text>
                  <Text style={[styles.selectorResumenValor, { color: colores.texto }]}>
                    {productoSelector.stock + cantidadNumero}
                  </Text>
                </View>
              </View>
            ) : null}
          </>
        ) : null}
      </Hoja>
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

  selectorPie: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  selectorProducto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    borderWidth: 1,
    borderRadius: radius.tarjeta,
    padding: spacing.sm + 2,
    marginBottom: spacing.lg,
  },
  selectorEmoji: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectorEmojiTexto: { fontSize: 26 },
  selectorNombre: {
    fontSize: typography.cuerpo,
    fontFamily: fuentes.semibold,
    letterSpacing: -0.1,
  },
  selectorMeta: {
    fontSize: 12,
    fontFamily: fuentes.medium,
    marginTop: 2,
  },
  selectorEnCompra: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  selectorEnCompraTexto: {
    fontSize: 10,
    fontFamily: fuentes.semibold,
    fontVariant: ['tabular-nums'],
  },
  selectorEtiqueta: {
    fontSize: 11,
    fontFamily: fuentes.semibold,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    marginBottom: spacing.xs + 2,
  },
  selectorControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: 6,
  },
  selectorPaso: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectorInput: {
    flex: 1,
    height: 56,
    padding: 0,
    textAlign: 'center',
    fontSize: 30,
    fontFamily: fuentes.display,
    fontVariant: ['tabular-nums'],
  },
  selectorAyuda: {
    fontSize: 12,
    fontFamily: fuentes.regular,
    lineHeight: 17,
    marginTop: spacing.sm,
  },
  selectorResumen: {
    borderRadius: radius.tarjeta,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: spacing.xs + 2,
    marginTop: spacing.md,
  },
  selectorResumenFila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  selectorResumenSeparador: {
    borderTopWidth: 1,
    paddingTop: spacing.xs + 2,
  },
  selectorResumenEtiqueta: {
    flex: 1,
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.medium,
  },
  selectorResumenValor: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    fontVariant: ['tabular-nums'],
  },
});

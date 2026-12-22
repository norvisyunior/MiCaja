import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useSQLiteContext } from 'expo-sqlite';
import { obtenerSettings } from '../db/repos/settings';
import type { LineaCompraBorrador } from '../store/compraBorrador';
import { totalBorrador, useCompraBorrador } from '../store/compraBorrador';
import { useAvisos } from '../store/avisos';
import { useTema } from '../store/tema';
import {
  Boton,
  Contador,
  Encabezado,
  ListaVacia,
  Pantalla,
  Superficie,
  Tarjeta,
} from '../components/UI';
import { CampoCompacto, PasosCompra } from '../components/ComprasUI';
import { fuentes, radius, spacing, typography } from '../theme';
import { formatearDinero } from '../utils/fechas';
import { subtotalLineaCompra } from '../utils/compra';
import type { ParamListRaiz } from '../navigation';

function TarjetaLinea({
  linea,
  simbolo,
  onMas,
  onMenos,
  onQuitar,
  onCosto,
}: {
  linea: LineaCompraBorrador;
  simbolo: string;
  onMas: () => void;
  onMenos: () => void;
  onQuitar: () => void;
  onCosto: (texto: string) => void;
}) {
  const { colores } = useTema();
  const subtotal = subtotalLineaCompra(linea.cantidad, linea.costo);
  const subtotalTexto =
    subtotal === null ? '' : formatearDinero(subtotal, simbolo);
  const pulso = useRef(new Animated.Value(1)).current;
  const subtotalAnterior = useRef(subtotalTexto);

  useEffect(() => {
    if (subtotalTexto !== '' && subtotalAnterior.current !== '' && subtotalAnterior.current !== subtotalTexto) {
      pulso.setValue(0.9);
      Animated.spring(pulso, {
        toValue: 1,
        useNativeDriver: true,
        speed: 20,
        bounciness: 7,
      }).start();
    }
    subtotalAnterior.current = subtotalTexto;
  }, [subtotalTexto, pulso]);

  return (
    <Tarjeta estilo={styles.tarjetaLinea} padding={spacing.sm + 4}>
      <View style={styles.lineaCabecera}>
        <View style={[styles.lineaEmoji, { backgroundColor: colores.superficieSuave }]}>
          <Text style={styles.lineaEmojiTexto}>{linea.emoji || '📦'}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={[styles.lineaNombre, { color: colores.texto }]}
            numberOfLines={1}
          >
            {linea.nombre}
          </Text>
          <Text
            style={[styles.lineaMeta, { color: colores.textoSuave }]}
            numberOfLines={1}
          >
            Unidad · Existencia {linea.stock}
          </Text>
        </View>
        <Pressable
          onPress={onQuitar}
          accessibilityRole="button"
          accessibilityLabel={`Eliminar ${linea.nombre}`}
          hitSlop={6}
          style={({ pressed }) => [
            styles.quitarBtn,
            {
              backgroundColor: colores.peligroSuave,
              opacity: pressed ? 0.65 : 1,
              transform: [{ scale: pressed ? 0.9 : 1 }],
            },
          ]}
        >
          <MaterialIcons name="delete-outline" size={18} color={colores.peligro} />
        </Pressable>
      </View>

      <View style={styles.controlesFila}>
        <Contador cantidad={linea.cantidad} onMas={onMas} onMenos={onMenos} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <CampoCompacto
            etiqueta="Costo unitario"
            valor={linea.costo}
            onChange={onCosto}
            icono="payments"
            teclado="decimal-pad"
            placeholder="0.00"
            sufijo={simbolo}
          />
        </View>
      </View>

      <View style={[styles.subtotalFila, { borderTopColor: colores.borde }]}>
        <Text style={[styles.subtotalEtiqueta, { color: colores.textoSuave }]}>
          Subtotal
        </Text>
        <Animated.Text
          style={[
            styles.subtotalValor,
            {
              color: subtotal === null ? colores.peligro : colores.texto,
              transform: [{ scale: pulso }],
            },
          ]}
          numberOfLines={1}
        >
          {subtotal === null ? 'Ingresa un costo válido' : subtotalTexto}
        </Animated.Text>
      </View>
    </Tarjeta>
  );
}

export default function ComprasDetalleScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NativeStackNavigationProp<ParamListRaiz>>();
  const mostrarAviso = useAvisos((s) => s.mostrar);

  const lineas = useCompraBorrador((s) => s.lineas);
  const aumentar = useCompraBorrador((s) => s.aumentar);
  const disminuir = useCompraBorrador((s) => s.disminuir);
  const quitar = useCompraBorrador((s) => s.quitar);
  const setCosto = useCompraBorrador((s) => s.setCosto);

  const [simbolo, setSimbolo] = useState('$');

  useFocusEffect(
    useCallback(() => {
      let activo = true;
      void obtenerSettings(db)
        .then((conf) => {
          if (activo) setSimbolo(conf.simboloMoneda || '$');
        })
        .catch(() => {});
      return () => {
        activo = false;
      };
    }, [db])
  );

  const total = useMemo(() => totalBorrador(lineas), [lineas]);
  const hayCostosInvalidos = lineas.some(
    (linea) => subtotalLineaCompra(linea.cantidad, linea.costo) === null
  );

  function actualizarCosto(productoId: number, texto: string) {
    const limpio = texto.replace(/[^\d.,]/g, '').slice(0, 14);
    setCosto(productoId, limpio);
  }

  function continuarAlPago() {
    if (lineas.length === 0) {
      mostrarAviso('Compra vacía', 'Agrega al menos un producto a la compra.');
      return;
    }
    const invalida = lineas.find(
      (linea) => subtotalLineaCompra(linea.cantidad, linea.costo) === null
    );
    if (invalida) {
      mostrarAviso(
        'Costo inválido',
        `Revisa el costo unitario de "${invalida.nombre}". Debe ser un número mayor que cero.`
      );
      return;
    }
    navigation.navigate('ComprasPago');
  }

  return (
    <Pantalla>
      <Encabezado
        titulo="Detalle de la compra"
        onAtras={() => navigation.goBack()}
      />
      <Superficie>
        <PasosCompra paso={1} />
        {lineas.length === 0 ? (
          <View style={{ flex: 1, padding: spacing.md, gap: spacing.md }}>
            <Tarjeta>
              <ListaVacia
                emoji="🛒"
                titulo="Tu compra está vacía"
                subtitulo="Agrega productos para armar el detalle de la compra."
              />
            </Tarjeta>
            <Boton
              titulo="Agregar producto"
              icono="add"
              onPress={() => navigation.popTo('ComprasNueva')}
            />
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.contenido}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={{ gap: spacing.sm }}>
              {lineas.map((linea) => (
                <TarjetaLinea
                  key={linea.productoId}
                  linea={linea}
                  simbolo={simbolo}
                  onMas={() => aumentar(linea.productoId)}
                  onMenos={() => disminuir(linea.productoId)}
                  onQuitar={() => quitar(linea.productoId)}
                  onCosto={(texto) => actualizarCosto(linea.productoId, texto)}
                />
              ))}
            </View>

            <Pressable
              onPress={() => navigation.popTo('ComprasNueva')}
              accessibilityRole="button"
              accessibilityLabel="Agregar otro producto"
              style={({ pressed }) => [
                styles.agregarOtro,
                {
                  borderColor: colores.primario,
                  backgroundColor: pressed ? colores.primarioSuave : 'transparent',
                },
              ]}
            >
              <MaterialIcons name="add-circle-outline" size={20} color={colores.primario} />
              <Text style={[styles.agregarOtroTexto, { color: colores.primario }]}>
                Agregar otro producto
              </Text>
            </Pressable>

            <View
              style={[
                styles.totalCard,
                {
                  backgroundColor: colores.primarioSuave,
                  borderColor: colores.primario + '33',
                },
              ]}
            >
              <View
                style={[
                  styles.totalIcono,
                  { backgroundColor: colores.superficie },
                ]}
              >
                <MaterialIcons name="account-balance-wallet" size={21} color={colores.primario} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.totalEtiqueta, { color: colores.primario }]}>
                  Total de la compra
                </Text>
                <Text
                  style={[styles.totalValor, { color: colores.texto }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.65}
                >
                  {formatearDinero(total, simbolo)}
                </Text>
              </View>
            </View>

            {hayCostosInvalidos ? (
              <View style={styles.avisoFila}>
                <MaterialIcons name="error-outline" size={16} color={colores.peligro} />
                <Text style={[styles.avisoTexto, { color: colores.peligro }]}>
                  Completa el costo unitario de todos los productos para continuar.
                </Text>
              </View>
            ) : null}

            <Boton
              titulo="Continuar al pago"
              icono="arrow-forward"
              tamanio="lg"
              bloqueado={hayCostosInvalidos || total <= 0}
              onPress={continuarAlPago}
            />
            <Text style={[styles.nota, { color: colores.textoSuave }]}>
              Se actualizará el stock y el último costo de cada producto.
            </Text>
          </ScrollView>
        )}
      </Superficie>
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  contenido: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },

  tarjetaLinea: { gap: spacing.sm + 2 },
  lineaCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  lineaEmoji: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineaEmojiTexto: { fontSize: 21 },
  lineaNombre: {
    fontSize: typography.cuerpoChico + 0.5,
    fontFamily: fuentes.semibold,
    letterSpacing: -0.1,
  },
  lineaMeta: {
    fontSize: 11,
    fontFamily: fuentes.regular,
    marginTop: 2,
  },
  quitarBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },

  controlesFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },

  subtotalFila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  subtotalEtiqueta: {
    fontSize: 11,
    fontFamily: fuentes.medium,
    letterSpacing: 0.2,
    textTransform: 'uppercase',
  },
  subtotalValor: {
    flexShrink: 1,
    fontSize: typography.cuerpo,
    fontFamily: fuentes.display,
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },

  agregarOtro: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    height: 48,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  agregarOtroTexto: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
  },

  totalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    borderWidth: 1,
    borderRadius: radius.tarjeta,
    padding: spacing.md,
  },
  totalIcono: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalEtiqueta: {
    fontSize: 10.5,
    fontFamily: fuentes.semibold,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  totalValor: {
    fontSize: typography.titulo,
    fontFamily: fuentes.display,
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },

  avisoFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  avisoTexto: {
    flex: 1,
    fontSize: 11.5,
    fontFamily: fuentes.medium,
    lineHeight: 16,
  },
  nota: {
    fontSize: 11,
    fontFamily: fuentes.regular,
    textAlign: 'center',
    lineHeight: 16,
  },
});

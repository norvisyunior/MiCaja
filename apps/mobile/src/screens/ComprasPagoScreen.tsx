import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { crearCompra } from '../db/repos/compras';
import { calcularDigitalLocal, calcularEfectivoLocal } from '../db/repos/capital';
import { obtenerSettings } from '../db/repos/settings';
import type { FormaPagoCompra, Settings } from '../types';
import { useAvisos } from '../store/avisos';
import { totalBorrador, useCompraBorrador } from '../store/compraBorrador';
import { useSesion } from '../store/sesion';
import { useTema } from '../store/tema';
import {
  Boton,
  Campo,
  Encabezado,
  EstadoCarga,
  Exito,
  ListaVacia,
  Pantalla,
  Superficie,
  Tarjeta,
  type NombreIcono,
} from '../components/UI';
import { OpcionPago, PasosCompra, TarjetaSaldo } from '../components/ComprasUI';
import { fuentes, radius, spacing, typography } from '../theme';
import { formatearDinero } from '../utils/fechas';
import {
  desglosePagoCompra,
  ETIQUETAS_FORMA_PAGO_COMPRA,
  formatearMontoCompraInput,
  mensajeErrorCompra,
  parsearCantidadCompra,
  parsearCostoCompra,
  parsearMontoCompra,
  redondearCompra,
  subtotalLineaCompra,
} from '../utils/compra';
import type { ParamListRaiz } from '../navigation';

const METODOS: {
  id: FormaPagoCompra;
  icono: NombreIcono;
  titulo: string;
  descripcion: string;
}[] = [
  {
    id: 'efectivo',
    icono: 'payments',
    titulo: 'Efectivo',
    descripcion: 'Paga con el efectivo disponible en caja.',
  },
  {
    id: 'digital',
    icono: 'credit-card',
    titulo: 'Transferencia',
    descripcion: 'Paga con el saldo digital disponible.',
  },
  {
    id: 'mixto',
    icono: 'swap-horiz',
    titulo: 'Mixto',
    descripcion: 'Combina efectivo y transferencia en la misma compra.',
  },
];

function FilaResumen({
  etiqueta,
  valor,
  simbolo,
  destacada,
  colorValor,
}: {
  etiqueta: string;
  valor: number;
  simbolo: string;
  destacada?: boolean;
  colorValor?: string;
}) {
  const { colores } = useTema();
  const pulso = useRef(new Animated.Value(1)).current;
  const anterior = useRef(valor);

  useEffect(() => {
    if (anterior.current !== valor) {
      pulso.setValue(0.92);
      Animated.spring(pulso, {
        toValue: 1,
        useNativeDriver: true,
        speed: 18,
        bounciness: 7,
      }).start();
    }
    anterior.current = valor;
  }, [valor, pulso]);

  return (
    <View
      style={[
        styles.resumenFila,
        destacada && {
          marginTop: spacing.xs,
          paddingTop: spacing.sm,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colores.borde,
        },
      ]}
    >
      <Text
        style={[
          styles.resumenEtiqueta,
          {
            color: destacada ? colores.texto : colores.textoSuave,
            fontFamily: destacada ? fuentes.semibold : fuentes.regular,
            fontSize: destacada ? typography.cuerpoChico : 12,
          },
        ]}
      >
        {etiqueta}
      </Text>
      <Animated.Text
        style={[
          {
            color: colorValor ?? colores.texto,
            fontFamily: destacada ? fuentes.display : fuentes.semibold,
            fontSize: destacada ? typography.subtitulo : typography.cuerpoChico,
            letterSpacing: destacada ? -0.4 : -0.1,
            fontVariant: ['tabular-nums'],
            transform: [{ scale: pulso }],
          },
        ]}
        numberOfLines={1}
      >
        {formatearDinero(valor, simbolo)}
      </Animated.Text>
    </View>
  );
}

export default function ComprasPagoScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NativeStackNavigationProp<ParamListRaiz>>();
  const usuario = useSesion((s) => s.usuario);
  const mostrarAviso = useAvisos((s) => s.mostrar);

  const lineas = useCompraBorrador((s) => s.lineas);
  const proveedor = useCompraBorrador((s) => s.proveedor);
  const limpiar = useCompraBorrador((s) => s.limpiar);

  const [settings, setSettings] = useState<Settings | null>(null);
  const [efectivo, setEfectivo] = useState(0);
  const [digital, setDigital] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [formaPago, setFormaPago] = useState<FormaPagoCompra>('efectivo');
  const [efectivoTexto, setEfectivoTexto] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [resultado, setResultado] = useState<{
    total: number;
    formaPago: FormaPagoCompra;
    montoEfectivo: number;
    montoDigital: number;
    proveedorNombre: string | null;
  } | null>(null);

  const aparicion = useRef(new Animated.Value(0)).current;

  const cargar = useCallback(async () => {
    try {
      const [conf, cash, dig] = await Promise.all([
        obtenerSettings(db),
        calcularEfectivoLocal(db),
        calcularDigitalLocal(db),
      ]);
      setSettings(conf);
      setEfectivo(cash);
      setDigital(dig);
    } catch {
      mostrarAviso('Error', 'No se pudieron cargar los saldos disponibles.');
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
  }, [aparicion, cargando, resultado]);

  const simbolo = settings?.simboloMoneda ?? '$';
  const total = useMemo(() => totalBorrador(lineas), [lineas]);
  const hayInvalidos = lineas.some(
    (linea) => subtotalLineaCompra(linea.cantidad, linea.costo) === null
  );
  const saldo = formaPago === 'digital' ? digital : efectivo;
  const saldoInsuficiente = formaPago !== 'mixto' && total > saldo + 0.0001;
  const efectivoMixto = parsearMontoCompra(efectivoTexto);
  const montoEfectivo =
    formaPago === 'efectivo'
      ? total
      : formaPago === 'mixto'
        ? redondearCompra(efectivoMixto ?? 0)
        : 0;
  const montoTransferencia =
    formaPago === 'digital'
      ? total
      : formaPago === 'mixto'
        ? redondearCompra(Math.max(0, total - (efectivoMixto ?? 0)))
        : 0;
  const mixtoInvalido =
    formaPago === 'mixto' &&
    total > 0 &&
    (efectivoMixto === null || montoEfectivo <= 0 || montoTransferencia <= 0);
  const efectivoInsuficiente =
    formaPago === 'mixto' &&
    !mixtoInvalido &&
    montoEfectivo > efectivo + 0.0001;
  const digitalInsuficiente =
    formaPago === 'mixto' &&
    !mixtoInvalido &&
    montoTransferencia > digital + 0.0001;
  const bloqueado =
    hayInvalidos ||
    total <= 0 ||
    (formaPago === 'mixto'
      ? mixtoInvalido || efectivoInsuficiente || digitalInsuficiente
      : saldoInsuficiente);

  function volverAlHub() {
    navigation.popTo('Compras');
  }

  async function registrar() {
    if (guardando) return;
    if (lineas.length === 0) {
      mostrarAviso('Compra vacía', 'Agrega al menos un producto a la compra.');
      return;
    }
    const items: { productoId: number; cantidad: number; costoUnitario: number }[] = [];
    for (const linea of lineas) {
      const cantidad = parsearCantidadCompra(linea.cantidad);
      const costo = parsearCostoCompra(linea.costo);
      if (cantidad === null) {
        mostrarAviso(
          'Cantidad inválida',
          `Revisa la cantidad de "${linea.nombre}". Debe ser un entero mayor que cero.`
        );
        return;
      }
      if (costo === null) {
        mostrarAviso(
          'Costo inválido',
          `Revisa el costo unitario de "${linea.nombre}". Debe ser mayor que cero.`
        );
        return;
      }
      items.push({ productoId: linea.productoId, cantidad, costoUnitario: costo });
    }

    const totalCompra = redondearCompra(
      items.reduce((suma, item) => suma + item.cantidad * item.costoUnitario, 0)
    );

    let desglose: { efectivo: number; digital: number };
    if (formaPago === 'mixto') {
      const parteEfectivo = parsearMontoCompra(efectivoTexto);
      const parteDigital =
        parteEfectivo === null ? 0 : redondearCompra(totalCompra - parteEfectivo);
      const calculado =
        parteEfectivo === null
          ? null
          : desglosePagoCompra('mixto', totalCompra, parteEfectivo, parteDigital);
      if (!calculado) {
        const { titulo, mensaje } = mensajeErrorCompra('MONTO_PAGO_INVALIDO');
        mostrarAviso(titulo, mensaje);
        return;
      }
      if (calculado.efectivo > efectivo + 0.0001) {
        mostrarAviso(
          'Saldo insuficiente',
          `El efectivo disponible es ${formatearDinero(
            Math.max(0, efectivo),
            simbolo
          )} y la parte en efectivo es ${formatearDinero(calculado.efectivo, simbolo)}.`
        );
        return;
      }
      if (calculado.digital > digital + 0.0001) {
        mostrarAviso(
          'Saldo insuficiente',
          `El saldo digital disponible es ${formatearDinero(
            Math.max(0, digital),
            simbolo
          )} y la parte por transferencia es ${formatearDinero(calculado.digital, simbolo)}.`
        );
        return;
      }
      desglose = calculado;
    } else {
      const disponible = formaPago === 'efectivo' ? efectivo : digital;
      if (totalCompra > disponible + 0.0001) {
        mostrarAviso(
          'Saldo insuficiente',
          `El saldo disponible es ${formatearDinero(Math.max(0, disponible), simbolo)}.`
        );
        return;
      }
      const calculado = desglosePagoCompra(formaPago, totalCompra);
      if (!calculado) {
        const { titulo, mensaje } = mensajeErrorCompra('FORMA_PAGO_INVALIDA');
        mostrarAviso(titulo, mensaje);
        return;
      }
      desglose = calculado;
    }

    setGuardando(true);
    try {
      const compra = await crearCompra(db, {
        usuarioId: usuario?.id ?? 0,
        fecha: new Date().toISOString(),
        formaPago,
        montoEfectivo: desglose.efectivo,
        montoDigital: desglose.digital,
        proveedorId: proveedor?.id ?? null,
        items,
      });
      setResultado({
        total: compra.total,
        formaPago,
        montoEfectivo: compra.montoEfectivo,
        montoDigital: compra.montoDigital,
        proveedorNombre: compra.proveedorNombre ?? null,
      });
      setEfectivoTexto('');
      limpiar();
    } catch (e) {
      const codigo = e instanceof Error ? e.message : '';
      const { titulo, mensaje } = mensajeErrorCompra(codigo);
      mostrarAviso(titulo, mensaje);
      if (
        codigo === 'SALDO_INSUFICIENTE' ||
        codigo === 'PRODUCTO_INVALIDO' ||
        codigo === 'MONTO_PAGO_INVALIDO' ||
        codigo === 'PROVEEDOR_NO_ENCONTRADO' ||
        codigo === 'PROVEEDOR_INVALIDO'
      ) {
        void cargar();
      }
    } finally {
      setGuardando(false);
    }
  }

  if (cargando && !settings) {
    return (
      <Pantalla>
        <Encabezado titulo="Método de pago" onAtras={() => navigation.goBack()} />
        <Superficie>
          <PasosCompra paso={2} />
          <EstadoCarga />
        </Superficie>
      </Pantalla>
    );
  }

  if (resultado) {
    return (
      <Pantalla>
        <Encabezado titulo="Método de pago" onAtras={volverAlHub} />
        <Superficie>
          <PasosCompra paso={3} />
          <ScrollView
            contentContainerStyle={styles.exitoContenido}
            showsVerticalScrollIndicator={false}
          >
            <Exito
              titulo="Compra registrada"
              mensaje={
                resultado.formaPago === 'mixto'
                  ? `Se registró la compra por ${formatearDinero(
                      resultado.total,
                      simbolo
                    )} en pago mixto: ${formatearDinero(
                      resultado.montoEfectivo,
                      simbolo
                    )} en efectivo y ${formatearDinero(
                      resultado.montoDigital,
                      simbolo
                    )} por transferencia.${
                      resultado.proveedorNombre
                        ? ` Proveedor: ${resultado.proveedorNombre}.`
                        : ''
                    } El inventario y los saldos ya están actualizados.`
                  : `Se registró la compra por ${formatearDinero(
                      resultado.total,
                      simbolo
                    )} con ${
                      ETIQUETAS_FORMA_PAGO_COMPRA[resultado.formaPago]
                    }.${
                      resultado.proveedorNombre
                        ? ` Proveedor: ${resultado.proveedorNombre}.`
                        : ''
                    } El inventario y el saldo ya están actualizados.`
              }
            >
              <View style={{ height: spacing.lg }} />
              <Boton
                titulo="Volver a Compras"
                icono="shopping-cart"
                tamanio="lg"
                onPress={volverAlHub}
                estilo={{ alignSelf: 'stretch' }}
              />
            </Exito>
          </ScrollView>
        </Superficie>
      </Pantalla>
    );
  }

  if (lineas.length === 0) {
    return (
      <Pantalla>
        <Encabezado titulo="Método de pago" onAtras={() => navigation.goBack()} />
        <Superficie>
          <PasosCompra paso={2} />
          <View style={{ flex: 1, padding: spacing.md, gap: spacing.md }}>
            <Tarjeta>
              <ListaVacia
                emoji="🧾"
                titulo="No hay productos por pagar"
                subtitulo="Agrega productos desde Nueva compra para continuar."
              />
            </Tarjeta>
            <Boton titulo="Volver a Compras" icono="arrow-back" onPress={volverAlHub} />
          </View>
        </Superficie>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado titulo="Método de pago" onAtras={() => navigation.goBack()} />
      <Superficie>
        <PasosCompra paso={2} />
        <Animated.View
          style={{
            flex: 1,
            opacity: aparicion,
            transform: [
              {
                translateY: aparicion.interpolate({
                  inputRange: [0, 1],
                  outputRange: [10, 0],
                }),
              },
            ],
          }}
        >
          <ScrollView
            contentContainerStyle={styles.contenido}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.saldosFila}>
              <TarjetaSaldo
                icono="payments"
                etiqueta="Efectivo disponible"
                valor={efectivo}
                simbolo={simbolo}
              />
              <TarjetaSaldo
                icono="credit-card"
                etiqueta="Transferencia disponible"
                valor={digital}
                simbolo={simbolo}
              />
            </View>

            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.seccion, { color: colores.textoSuave }]}>
                Selecciona el método
              </Text>
              {METODOS.map((metodo) => (
                <OpcionPago
                  key={metodo.id}
                  icono={metodo.icono}
                  titulo={metodo.titulo}
                  descripcion={metodo.descripcion}
                  seleccionado={formaPago === metodo.id}
                  onPress={() => setFormaPago(metodo.id)}
                />
              ))}
            </View>

            {formaPago === 'mixto' ? (
              <Tarjeta estilo={{ gap: spacing.xs }}>
                <View style={styles.mixtoCabecera}>
                  <View
                    style={[styles.mixtoIcono, { backgroundColor: colores.primarioSuave }]}
                  >
                    <MaterialIcons name="swap-horiz" size={18} color={colores.primario} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.mixtoTitulo, { color: colores.texto }]}>
                      Pago mixto
                    </Text>
                    <Text style={[styles.mixtoDesc, { color: colores.textoSuave }]}>
                      Escribe la parte en efectivo; el resto se cobra por transferencia.
                    </Text>
                  </View>
                </View>
                <Campo
                  etiqueta="Monto en efectivo"
                  valor={efectivoTexto}
                  onChange={(texto) => setEfectivoTexto(formatearMontoCompraInput(texto))}
                  placeholder="0.00"
                  icono="payments"
                  teclado="decimal-pad"
                  sufijo={simbolo}
                />
                <View style={styles.mixtoResumen}>
                  <Text style={[styles.mixtoResumenEtiqueta, { color: colores.textoSuave }]}>
                    Por transferencia
                  </Text>
                  <Text style={[styles.mixtoResumenValor, { color: colores.texto }]}>
                    {formatearDinero(montoTransferencia, simbolo)}
                  </Text>
                </View>
              </Tarjeta>
            ) : null}

            <Tarjeta estilo={{ gap: 2 }}>
              <View style={styles.resumenCabecera}>
                <View
                  style={[
                    styles.resumenIcono,
                    { backgroundColor: colores.primarioSuave },
                  ]}
                >
                  <MaterialIcons name="receipt-long" size={18} color={colores.primario} />
                </View>
                <Text style={[styles.resumenTitulo, { color: colores.texto }]}>
                  Resumen de pago
                </Text>
              </View>
              <FilaResumen etiqueta="Total de productos" valor={total} simbolo={simbolo} />
              <FilaResumen
                etiqueta="Efectivo"
                valor={montoEfectivo}
                simbolo={simbolo}
                colorValor={montoEfectivo > 0 ? colores.primario : undefined}
              />
              <FilaResumen
                etiqueta="Transferencia"
                valor={montoTransferencia}
                simbolo={simbolo}
                colorValor={montoTransferencia > 0 ? colores.primario : undefined}
              />
              <FilaResumen
                etiqueta="Total a pagar"
                valor={total}
                simbolo={simbolo}
                destacada
              />
            </Tarjeta>

            {hayInvalidos ? (
              <View style={[styles.alerta, { backgroundColor: colores.peligroSuave }]}>
                <MaterialIcons name="error-outline" size={18} color={colores.peligro} />
                <Text style={[styles.alertaTexto, { color: colores.peligro }]}>
                  Hay productos con costo unitario inválido. Vuelve al detalle para corregirlos.
                </Text>
              </View>
            ) : formaPago === 'mixto' && mixtoInvalido ? (
              <View style={[styles.alerta, { backgroundColor: colores.peligroSuave }]}>
                <MaterialIcons name="error-outline" size={18} color={colores.peligro} />
                <Text style={[styles.alertaTexto, { color: colores.peligro }]}>
                  Monto mixto inválido. El efectivo debe ser mayor que cero y menor que el total
                  para dejar una parte por transferencia.
                </Text>
              </View>
            ) : formaPago === 'mixto' && efectivoInsuficiente && digitalInsuficiente ? (
              <View style={[styles.alerta, { backgroundColor: colores.peligroSuave }]}>
                <MaterialIcons name="error-outline" size={18} color={colores.peligro} />
                <Text style={[styles.alertaTexto, { color: colores.peligro }]}>
                  Saldo insuficiente en ambos métodos. Efectivo disponible:{' '}
                  {formatearDinero(Math.max(0, efectivo), simbolo)}; transferencia disponible:{' '}
                  {formatearDinero(Math.max(0, digital), simbolo)}.
                </Text>
              </View>
            ) : formaPago === 'mixto' && efectivoInsuficiente ? (
              <View style={[styles.alerta, { backgroundColor: colores.peligroSuave }]}>
                <MaterialIcons name="error-outline" size={18} color={colores.peligro} />
                <Text style={[styles.alertaTexto, { color: colores.peligro }]}>
                  Efectivo insuficiente. Disponible:{' '}
                  {formatearDinero(Math.max(0, efectivo), simbolo)}.
                </Text>
              </View>
            ) : formaPago === 'mixto' && digitalInsuficiente ? (
              <View style={[styles.alerta, { backgroundColor: colores.peligroSuave }]}>
                <MaterialIcons name="error-outline" size={18} color={colores.peligro} />
                <Text style={[styles.alertaTexto, { color: colores.peligro }]}>
                  Transferencia insuficiente. Disponible:{' '}
                  {formatearDinero(Math.max(0, digital), simbolo)}.
                </Text>
              </View>
            ) : saldoInsuficiente ? (
              <View style={[styles.alerta, { backgroundColor: colores.peligroSuave }]}>
                <MaterialIcons name="error-outline" size={18} color={colores.peligro} />
                <Text style={[styles.alertaTexto, { color: colores.peligro }]}>
                  Saldo insuficiente. Disponible:{' '}
                  {formatearDinero(Math.max(0, saldo), simbolo)}.
                </Text>
              </View>
            ) : null}

            <Boton
              titulo="Registrar compra"
              icono="check-circle-outline"
              tamanio="lg"
              cargando={guardando}
              bloqueado={bloqueado}
              onPress={() => void registrar()}
            />
            <Text style={[styles.nota, { color: colores.textoSuave }]}>
              {formaPago === 'mixto'
                ? 'La parte en efectivo saldrá de la caja y la transferencia del saldo digital; el inventario se sumará al confirmar.'
                : 'Se descontará el total del saldo seleccionado y se sumará al inventario.'}
            </Text>
          </ScrollView>
        </Animated.View>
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
  saldosFila: { flexDirection: 'row', gap: spacing.sm },
  seccion: {
    fontSize: typography.micro,
    fontFamily: fuentes.semibold,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    marginBottom: 1,
  },
  mixtoCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  mixtoIcono: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mixtoTitulo: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    letterSpacing: -0.1,
  },
  mixtoDesc: {
    fontSize: 11,
    fontFamily: fuentes.regular,
    lineHeight: 15,
    marginTop: 1,
  },
  mixtoResumen: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  mixtoResumenEtiqueta: {
    fontSize: 12,
    fontFamily: fuentes.regular,
  },
  mixtoResumenValor: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    fontVariant: ['tabular-nums'],
  },

  resumenCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  resumenIcono: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumenTitulo: {
    fontSize: typography.cuerpo,
    fontFamily: fuentes.semibold,
    letterSpacing: -0.1,
  },
  resumenFila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 4,
  },
  resumenEtiqueta: { flexShrink: 1 },

  alerta: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  alertaTexto: {
    flex: 1,
    fontSize: 12,
    fontFamily: fuentes.medium,
    lineHeight: 17,
  },

  nota: {
    fontSize: 11,
    fontFamily: fuentes.regular,
    textAlign: 'center',
    lineHeight: 16,
  },

  exitoContenido: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xxl,
  },
});

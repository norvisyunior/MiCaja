import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  calcularCapitalLocal,
  evolucionCapital,
  listarFlujosDigital,
  listarFlujosEfectivo,
  resumenDigitalPeriodo,
  resumenEfectivoPeriodo,
  type FlujoCapital,
  type PuntoEvolucion,
  type ResumenCapital,
  type ResumenDigitalPeriodo,
  type ResumenEfectivoPeriodo,
} from '../db/repos/capital';
import { obtenerSettings } from '../db/repos/settings';
import { type Settings } from '../types';
import { useAvisos } from '../store/avisos';
import { useSesion } from '../store/sesion';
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
  Tarjeta,
  type NombreIcono,
} from '../components/UI';
import { Barras } from '../components/Graficos';
import { fuentes, radius, spacing, typography, type PaletaColores } from '../theme';
import { formatearDinero, formatoFechaHora } from '../utils/fechas';
import { NOMBRES_FORMA_PAGO } from '../utils/calculos';
import {
  ORDENES_INVENTARIO,
  PERIODOS_CAPITAL,
  fechaATexto,
  nombreMovimiento,
  ordenarInventario,
  rangoPeriodoCapital,
  rangoPersonalizadoCapital,
  type OrdenInventario,
  type PeriodoCapital,
} from '../utils/capital';
import type { ParamListRaiz, ParamListTabs } from '../navigation';

const TITULOS: Record<'efectivo' | 'digital' | 'inventario', { titulo: string; sub: string }> = {
  efectivo: { titulo: 'Efectivo disponible', sub: 'Saldo real de la caja' },
  digital: { titulo: 'Tarjetas y cuentas', sub: 'Cobros electrónicos del negocio' },
  inventario: { titulo: 'Inventario a precio de venta', sub: 'Valor comercial de tu mercancía' },
};

function iconoFlujo(tipo: string): NombreIcono {
  if (tipo === 'venta') return 'point-of-sale';
  if (tipo === 'entrada') return 'arrow-downward';
  if (tipo === 'retiro') return 'arrow-upward';
  if (tipo === 'gasto') return 'receipt-long';
  if (tipo === 'compra') return 'shopping-bag';
  return 'remove-circle-outline';
}

function esEntrada(tipo: string): boolean {
  return tipo === 'venta' || tipo === 'entrada';
}

function colorFlujo(tipo: string, colores: PaletaColores): string {
  if (esEntrada(tipo)) return colores.exito;
  if (tipo === 'retiro') return colores.info;
  return colores.textoSuave;
}

export default function CapitalDetalleScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz & ParamListTabs>>();
  const route = useRoute<RouteProp<ParamListRaiz, 'CapitalDetalle'>>();
  const usuario = useSesion((s) => s.usuario);
  const mostrarAviso = useAvisos((s) => s.mostrar);

  const tipo = route.params.tipo;

  const [periodo, setPeriodo] = useState<PeriodoCapital>('mes');
  const [personalizado, setPersonalizado] = useState(() => {
    const hoy = fechaATexto(new Date().toISOString());
    return { desde: hoy, hasta: hoy };
  });
  const [desdeTexto, setDesdeTexto] = useState(personalizado.desde);
  const [hastaTexto, setHastaTexto] = useState(personalizado.hasta);
  const [orden, setOrden] = useState<OrdenInventario>('mayorValor');

  const [resumen, setResumen] = useState<ResumenCapital | null>(null);
  const [efectivo, setEfectivo] = useState<ResumenEfectivoPeriodo | null>(null);
  const [digital, setDigital] = useState<ResumenDigitalPeriodo | null>(null);
  const [flujos, setFlujos] = useState<FlujoCapital[]>([]);
  const [evolucion, setEvolucion] = useState<PuntoEvolucion[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [cargando, setCargando] = useState(true);

  const [desde, hasta] = useMemo<[string, string]>(() => {
    if (periodo === 'personalizado') {
      return (
        rangoPersonalizadoCapital(personalizado.desde, personalizado.hasta) ??
        rangoPeriodoCapital('hoy')
      );
    }
    return rangoPeriodoCapital(periodo);
  }, [periodo, personalizado]);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [conf, cap] = await Promise.all([obtenerSettings(db), calcularCapitalLocal(db)]);
      setSettings(conf);
      setResumen(cap);

      if (tipo === 'efectivo') {
        const [res, fl, evo] = await Promise.all([
          resumenEfectivoPeriodo(db, desde, hasta),
          listarFlujosEfectivo(db, desde, hasta),
          evolucionCapital(db, desde, hasta),
        ]);
        setEfectivo(res);
        setFlujos(fl);
        setEvolucion(evo);
      } else if (tipo === 'digital') {
        const [res, fl, evo] = await Promise.all([
          resumenDigitalPeriodo(db, desde, hasta),
          listarFlujosDigital(db, desde, hasta),
          evolucionCapital(db, desde, hasta),
        ]);
        setDigital(res);
        setFlujos(fl);
        setEvolucion(evo);
      }
    } catch {
      mostrarAviso('Error', 'No se pudo cargar el detalle del capital.');
    } finally {
      setCargando(false);
    }
  }, [db, tipo, desde, hasta, mostrarAviso]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar])
  );

  function seleccionarPeriodo(id: PeriodoCapital) {
    if (id === 'personalizado') {
      setDesdeTexto(personalizado.desde);
      setHastaTexto(personalizado.hasta);
    }
    setPeriodo(id);
  }

  function aplicarPersonalizado() {
    const rango = rangoPersonalizadoCapital(desdeTexto, hastaTexto);
    if (!rango) {
      mostrarAviso(
        'Fechas inválidas',
        'Usa el formato AAAA-MM-DD y un rango válido (la fecha final no puede ser anterior a la inicial).'
      );
      return;
    }
    setPersonalizado({ desde: desdeTexto.trim(), hasta: hastaTexto.trim() });
    setPeriodo('personalizado');
  }

  const simbolo = settings?.simboloMoneda ?? '$';
  const esAdmin = usuario?.rol === 'admin';
  const encabezado = TITULOS[tipo];

  const productos = useMemo(
    () => (resumen ? ordenarInventario(resumen.productos, orden) : []),
    [resumen, orden]
  );

  const serie = evolucion.slice(-14);
  const serieVacia =
    serie.length === 0 ||
    serie.every((punto) =>
      (tipo === 'efectivo' ? punto.efectivo : punto.digital) === 0
    );

  if (!esAdmin) {
    return (
      <Pantalla>
        <Encabezado titulo={encabezado.titulo} onAtras={() => navigation.goBack()} />
        <Superficie>
          <Tarjeta>
            <Text style={[styles.sinDatos, { color: colores.textoSuave }]}>
              Esta información solo está disponible para administradores.
            </Text>
          </Tarjeta>
        </Superficie>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado
        titulo={encabezado.titulo}
        subtitulo={encabezado.sub}
        onAtras={() => navigation.goBack()}
        derecha={
          <Pressable
            onPress={() => void cargar()}
            accessibilityLabel="Actualizar"
            style={styles.botonActualizar}
          >
            <MaterialIcons name="refresh" size={21} color={colores.primario} />
          </Pressable>
        }
      />
      <Superficie>
        {cargando && !resumen ? (
          <EstadoCarga />
        ) : (
          <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
            {/* Saldo / valor principal */}
            <Tarjeta>
              <View style={styles.principalCabecera}>
                <View
                  style={[
                    styles.principalIcono,
                    {
                      backgroundColor:
                        tipo === 'efectivo'
                          ? colores.exitoSuave
                          : tipo === 'digital'
                            ? colores.infoSuave
                            : colores.primarioSuave,
                    },
                  ]}
                >
                  <MaterialIcons
                    name={tipo === 'efectivo' ? 'payments' : tipo === 'digital' ? 'credit-card' : 'inventory-2'}
                    size={22}
                    color={
                      tipo === 'efectivo'
                        ? colores.exito
                        : tipo === 'digital'
                          ? colores.info
                          : colores.primario
                    }
                  />
                </View>
                <Text style={[styles.principalEtiqueta, { color: colores.textoSuave }]}>
                  {tipo === 'efectivo' ? 'Saldo actual' : tipo === 'digital' ? 'Saldo disponible' : 'Valor comercial total'}
                </Text>
              </View>
              <Text style={[styles.principalValor, { color: colores.texto }]} numberOfLines={1} adjustsFontSizeToFit>
                {formatearDinero(
                  tipo === 'efectivo'
                    ? resumen?.efectivo ?? 0
                    : tipo === 'digital'
                      ? resumen?.digital ?? 0
                      : resumen?.valorVenta ?? 0,
                  simbolo
                )}
              </Text>

              {tipo === 'inventario' ? (
                <View style={styles.inventarioMetricas}>
                  <View style={styles.inventarioMetrica}>
                    <Text style={[styles.metricaLabel, { color: colores.textoSuave }]}>A costo</Text>
                    <Text style={[styles.metricaValor, { color: colores.texto }]} numberOfLines={1} adjustsFontSizeToFit>
                      {formatearDinero(resumen?.valorCosto ?? 0, simbolo)}
                    </Text>
                  </View>
                  <View style={[styles.metricaDivisor, { backgroundColor: colores.borde }]} />
                  <View style={styles.inventarioMetrica}>
                    <Text style={[styles.metricaLabel, { color: colores.textoSuave }]}>Diferencia potencial</Text>
                    <Text style={[styles.metricaValor, { color: colores.exito }]} numberOfLines={1} adjustsFontSizeToFit>
                      {formatearDinero(resumen?.diferencia ?? 0, simbolo)}
                    </Text>
                  </View>
                </View>
              ) : null}

              {tipo === 'digital' ? (
                <Text style={[styles.principalNota, { color: colores.textoSuave }]}>
                  Refleja los cobros electrónicos menos los pagos hechos por esa vía. MiCaja no
                  registra liquidaciones bancarias, así que no se muestran saldos pendientes de
                  acreditación.
                </Text>
              ) : null}
            </Tarjeta>

            {tipo !== 'inventario' ? (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsFila}
                >
                  {PERIODOS_CAPITAL.map((opcion) => (
                    <Chip
                      key={opcion.id}
                      etiqueta={opcion.corto}
                      activo={periodo === opcion.id}
                      onPress={() => seleccionarPeriodo(opcion.id)}
                    />
                  ))}
                </ScrollView>

                {periodo === 'personalizado' ? (
                  <Tarjeta>
                    <View style={styles.rangoFila}>
                      <View style={{ flex: 1 }}>
                        <Campo etiqueta="Desde" valor={desdeTexto} onChange={setDesdeTexto} teclado="default" maxLength={10} placeholder="AAAA-MM-DD" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Campo etiqueta="Hasta" valor={hastaTexto} onChange={setHastaTexto} teclado="default" maxLength={10} placeholder="AAAA-MM-DD" />
                      </View>
                    </View>
                    <Boton
                      titulo="Aplicar rango"
                      icono="check"
                      variante="secundario"
                      tamanio="sm"
                      onPress={aplicarPersonalizado}
                      estilo={{ marginTop: spacing.sm }}
                    />
                  </Tarjeta>
                ) : null}
              </>
            ) : null}

            {/* Resúmenes */}
            {tipo === 'efectivo' && efectivo ? (
              <Tarjeta>
                <Text style={[styles.tarjetaTitulo, { color: colores.texto }]}>Resumen del período</Text>
                <FilaResumen etiqueta="Fondo inicial de caja" valor={formatearDinero(efectivo.fondoInicial, simbolo)} colores={colores} />
                <FilaResumen etiqueta="Ventas en efectivo" valor={`+ ${formatearDinero(efectivo.ventasEfectivo, simbolo)}`} colores={colores} tono="positivo" />
                <FilaResumen etiqueta="Inyecciones de capital" valor={`+ ${formatearDinero(efectivo.inyecciones, simbolo)}`} colores={colores} tono="positivo" />
                <FilaResumen etiqueta="Extracciones de capital" valor={`− ${formatearDinero(efectivo.extracciones, simbolo)}`} colores={colores} />
                <FilaResumen etiqueta="Gastos desde caja" valor={`− ${formatearDinero(efectivo.gastosCaja, simbolo)}`} colores={colores} />
                <FilaResumen etiqueta="Compras pagadas en efectivo" valor={`− ${formatearDinero(efectivo.comprasCaja, simbolo)}`} colores={colores} />
                <FilaResumen etiqueta="Otras salidas" valor={`− ${formatearDinero(efectivo.otrasSalidas, simbolo)}`} colores={colores} />
                <FilaResumen
                  etiqueta="Flujo neto del período"
                  valor={formatearDinero(
                    efectivo.ventasEfectivo +
                      efectivo.inyecciones -
                      efectivo.extracciones -
                      efectivo.gastosCaja -
                      efectivo.comprasCaja -
                      efectivo.otrasSalidas,
                    simbolo
                  )}
                  colores={colores}
                  destacado
                />
              </Tarjeta>
            ) : null}

            {tipo === 'digital' && digital ? (
              <>
                <Tarjeta>
                  <Text style={[styles.tarjetaTitulo, { color: colores.texto }]}>Cobros por medio de pago</Text>
                  {digital.porForma.length === 0 ? (
                    <Text style={[styles.sinDatos, { color: colores.textoSuave }]}>Sin cobros electrónicos en el período</Text>
                  ) : (
                    digital.porForma.map((fila) => (
                      <FilaResumen
                        key={fila.formaPago}
                        etiqueta={NOMBRES_FORMA_PAGO[fila.formaPago] ?? fila.formaPago}
                        valor={formatearDinero(fila.total, simbolo)}
                        colores={colores}
                      />
                    ))
                  )}
                </Tarjeta>
                <Tarjeta>
                  <Text style={[styles.tarjetaTitulo, { color: colores.texto }]}>Resumen del período</Text>
                  <FilaResumen etiqueta="Cobros electrónicos" valor={`+ ${formatearDinero(digital.cobros, simbolo)}`} colores={colores} tono="positivo" />
                  <FilaResumen etiqueta="Pagos electrónicos" valor={`− ${formatearDinero(digital.gastos, simbolo)}`} colores={colores} />
                  <FilaResumen etiqueta="Compras pagadas por vía digital" valor={`− ${formatearDinero(digital.compras, simbolo)}`} colores={colores} />
                  <FilaResumen
                    etiqueta="Neto del período"
                    valor={formatearDinero(digital.cobros - digital.gastos - digital.compras, simbolo)}
                    colores={colores}
                    destacado
                  />
                </Tarjeta>
              </>
            ) : null}

            {/* Historial de flujos */}
            {tipo !== 'inventario' ? (
              <>
                <Text style={[styles.seccion, { color: colores.texto }]}>Historial de movimientos</Text>
                <Tarjeta>
                  {flujos.length === 0 ? (
                    <ListaVacia
                      emoji="🧾"
                      titulo="Sin movimientos en este período"
                      subtitulo="Prueba con otro rango de fechas."
                    />
                  ) : (
                    flujos.map((flujo, indice) => {
                      const color = colorFlujo(flujo.tipo, colores);
                      return (
                        <View
                          key={flujo.clave}
                          style={[
                            styles.flujoFila,
                            indice > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colores.borde },
                          ]}
                        >
                          <View style={[styles.flujoIcono, { backgroundColor: `${color}1F` }]}>
                            <MaterialIcons name={iconoFlujo(flujo.tipo)} size={18} color={color} />
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={[styles.flujoNombre, { color: colores.texto }]} numberOfLines={1}>
                              {nombreMovimiento(flujo.tipo)}
                            </Text>
                            <Text style={[styles.flujoDetalle, { color: colores.textoSuave }]} numberOfLines={1}>
                              {formatoFechaHora(flujo.fecha)}
                              {flujo.descripcion ? ` · ${flujo.descripcion}` : ''}
                            </Text>
                          </View>
                          <Text style={[styles.flujoMonto, { color }]} numberOfLines={1} adjustsFontSizeToFit>
                            {esEntrada(flujo.tipo) ? '+' : '−'}
                            {formatearDinero(flujo.monto, simbolo)}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </Tarjeta>

                <Tarjeta>
                  <View style={styles.tarjetaCabecera}>
                    <Text style={[styles.tarjetaTitulo, { color: colores.texto }]}>
                      {tipo === 'efectivo' ? 'Evolución del efectivo' : 'Evolución del saldo digital'}
                    </Text>
                    <MaterialIcons name="show-chart" size={20} color={colores.primario} />
                  </View>
                  {serieVacia ? (
                    <Text style={[styles.sinDatos, { color: colores.textoSuave }]}>
                      Sin datos suficientes para graficar.
                    </Text>
                  ) : (
                    <Barras
                      datos={serie.map((punto) => ({
                        etiqueta: `${punto.dia.slice(8, 10)}/${punto.dia.slice(5, 7)}`,
                        valor: Math.max(0, tipo === 'efectivo' ? punto.efectivo : punto.digital),
                      }))}
                      alto={110}
                    />
                  )}
                </Tarjeta>
              </>
            ) : null}

            {/* Inventario */}
            {tipo === 'inventario' && resumen ? (
              <>
                <Tarjeta>
                  <Text style={[styles.tarjetaTitulo, { color: colores.texto }]}>Resumen del inventario</Text>
                  <FilaResumen etiqueta="Productos con existencias" valor={String(resumen.productosConStock)} colores={colores} />
                  <FilaResumen etiqueta="Unidades en total" valor={String(resumen.productos.reduce((a, p) => a + p.cantidad, 0))} colores={colores} />
                  <FilaResumen etiqueta="Valor a precio de venta" valor={formatearDinero(resumen.valorVenta, simbolo)} colores={colores} destacado />
                  <FilaResumen etiqueta="Valor a precio de costo" valor={formatearDinero(resumen.valorCosto, simbolo)} colores={colores} />
                  <FilaResumen etiqueta="Diferencia potencial" valor={formatearDinero(resumen.diferencia, simbolo)} colores={colores} tono="positivo" />
                  {resumen.productosSinCosto > 0 ? (
                    <View style={styles.avisoFila}>
                      <MaterialIcons name="info-outline" size={18} color={colores.info} />
                      <Text style={[styles.avisoTexto, { color: colores.texto }]}>
                        {resumen.productosSinCosto} producto(s) sin costo registrado. Su valor a costo no se
                        incluye en el total.
                      </Text>
                    </View>
                  ) : null}
                </Tarjeta>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsFila}>
                  {ORDENES_INVENTARIO.map((opcion) => (
                    <Chip
                      key={opcion.id}
                      etiqueta={opcion.etiqueta}
                      activo={orden === opcion.id}
                      onPress={() => setOrden(opcion.id)}
                    />
                  ))}
                </ScrollView>

                <Tarjeta>
                  {productos.length === 0 ? (
                    <ListaVacia emoji="📦" titulo="Sin productos con existencias" subtitulo="El inventario está vacío." />
                  ) : (
                    productos.map((producto, indice) => (
                      <View
                        key={producto.productoId}
                        style={[
                          styles.productoFila,
                          indice > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colores.borde },
                        ]}
                      >
                        <Text style={styles.productoEmoji}>{producto.emoji}</Text>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[styles.productoNombre, { color: colores.texto }]} numberOfLines={1}>
                            {producto.nombre}
                          </Text>
                          <Text style={[styles.productoDetalle, { color: colores.textoSuave }]}>
                            {producto.cantidad} × {formatearDinero(producto.precio, simbolo)}
                          </Text>
                          <Text style={[styles.productoDetalle, { color: colores.textoSuave }]}>
                            Costo {producto.costo === null ? '—' : formatearDinero(producto.valorCosto, simbolo)}
                            {' · '}Dif. {producto.costo === null ? '—' : formatearDinero(producto.valorVenta - producto.valorCosto, simbolo)}
                          </Text>
                        </View>
                        <Text style={[styles.productoValor, { color: colores.texto }]} numberOfLines={1} adjustsFontSizeToFit>
                          {formatearDinero(producto.valorVenta, simbolo)}
                        </Text>
                      </View>
                    ))
                  )}
                </Tarjeta>
              </>
            ) : null}

            {tipo === 'efectivo' ? (
              <Tarjeta>
                <Text style={[styles.nota, { color: colores.textoSuave }]}>
                  El saldo de efectivo se calcula con el libro real de caja (fondo inicial, ventas
                  en efectivo, inyecciones, extracciones, gastos y otras salidas). No incluye el
                  inventario, que es un componente distinto del capital.
                </Text>
              </Tarjeta>
            ) : null}

            {tipo === 'inventario' ? (
              <Tarjeta>
                <Text style={[styles.nota, { color: colores.textoSuave }]}>
                  La diferencia potencial es un margen estimado a precio de venta actual, no una
                  ganancia realizada. El valor comercial del inventario no es dinero disponible
                  en caja.
                </Text>
              </Tarjeta>
            ) : null}
          </ScrollView>
        )}
      </Superficie>
    </Pantalla>
  );
}

function FilaResumen({
  etiqueta,
  valor,
  colores,
  destacado,
  tono,
}: {
  etiqueta: string;
  valor: string;
  colores: PaletaColores;
  destacado?: boolean;
  tono?: 'positivo';
}) {
  return (
    <View
      style={[
        styles.resumenFila,
        destacado && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colores.borde,
          marginTop: spacing.xs,
          paddingTop: spacing.sm,
        },
      ]}
    >
      <Text style={[styles.resumenEtiqueta, { color: colores.textoSuave }]}>{etiqueta}</Text>
      <Text
        style={[
          styles.resumenValor,
          {
            color: tono === 'positivo' ? colores.exito : colores.texto,
            fontFamily: destacado ? fuentes.bold : fuentes.semibold,
          },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {valor}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl },
  botonActualizar: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  sinDatos: { fontSize: typography.cuerpo, fontFamily: fuentes.regular, textAlign: 'center', paddingVertical: spacing.md },

  principalCabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  principalIcono: { width: 42, height: 42, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  principalEtiqueta: { fontSize: typography.cuerpoChico, fontFamily: fuentes.medium },
  principalValor: {
    fontSize: 36,
    fontFamily: fuentes.display,
    letterSpacing: -1.2,
    marginTop: spacing.sm,
    fontVariant: ['tabular-nums'],
  },
  principalNota: { fontSize: typography.micro, fontFamily: fuentes.regular, lineHeight: 17, marginTop: spacing.sm },

  inventarioMetricas: { flexDirection: 'row', alignItems: 'stretch', marginTop: spacing.md },
  inventarioMetrica: { flex: 1, minWidth: 0 },
  metricaDivisor: { width: StyleSheet.hairlineWidth, marginHorizontal: spacing.md },
  metricaLabel: { fontSize: typography.micro, fontFamily: fuentes.medium },
  metricaValor: { fontSize: typography.subtitulo, fontFamily: fuentes.display, letterSpacing: -0.5, marginTop: 2, fontVariant: ['tabular-nums'] },

  chipsFila: { flexDirection: 'row', gap: spacing.xs, paddingVertical: 2, paddingRight: spacing.md },
  rangoFila: { flexDirection: 'row', gap: spacing.sm },

  seccion: { fontSize: typography.destacado, fontFamily: fuentes.display, letterSpacing: -0.3, paddingHorizontal: 2 },
  tarjetaCabecera: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.sm },
  tarjetaTitulo: { fontSize: typography.destacado, fontFamily: fuentes.display, letterSpacing: -0.3, marginBottom: spacing.xs },
  resumenFila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 7 },
  resumenEtiqueta: { fontSize: typography.cuerpoChico, fontFamily: fuentes.regular, flexShrink: 1 },
  resumenValor: { fontSize: typography.cuerpo, fontVariant: ['tabular-nums'], flexShrink: 0 },
  avisoFila: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.sm },
  avisoTexto: { flex: 1, fontSize: typography.micro, fontFamily: fuentes.regular, lineHeight: 17 },

  flujoFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10 },
  flujoIcono: { width: 36, height: 36, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  flujoNombre: { fontSize: typography.cuerpo, fontFamily: fuentes.semibold },
  flujoDetalle: { fontSize: typography.micro, fontFamily: fuentes.regular, marginTop: 2 },
  flujoMonto: { fontSize: typography.cuerpoChico, fontFamily: fuentes.bold, fontVariant: ['tabular-nums'], maxWidth: 120, textAlign: 'right' },

  productoFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10 },
  productoEmoji: { fontSize: 22, width: 32, textAlign: 'center' },
  productoNombre: { fontSize: typography.cuerpo, fontFamily: fuentes.semibold },
  productoDetalle: { fontSize: typography.micro, fontFamily: fuentes.regular, marginTop: 2 },
  productoValor: { fontSize: typography.cuerpoChico, fontFamily: fuentes.bold, fontVariant: ['tabular-nums'], maxWidth: 110, textAlign: 'right' },

  nota: { fontSize: 11, fontFamily: fuentes.regular, lineHeight: 16 },
});

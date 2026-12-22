import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { listarCompras } from '../db/repos/compras';
import { obtenerSettings } from '../db/repos/settings';
import type { Compra, Settings } from '../types';
import { useAvisos } from '../store/avisos';
import { useCompraBorrador } from '../store/compraBorrador';
import { useSesion } from '../store/sesion';
import { useTema } from '../store/tema';
import {
  Boton,
  Encabezado,
  EstadoCarga,
  Gradiente,
  ListaVacia,
  Pantalla,
  Superficie,
  Tarjeta,
  type NombreIcono,
} from '../components/UI';
import { estilosCompras, NotaCompras } from '../components/ComprasUI';
import {
  FiltroFechaCompras,
  useFiltroFechaCompras,
} from '../components/FiltroFechaCompras';
import { fuentes, gradientes, radius, sombraTarjeta, spacing, typography } from '../theme';
import { formatearDinero } from '../utils/fechas';
import { filtrarPorRangoFecha } from '../utils/filtroFecha';
import type { ParamListRaiz } from '../navigation';

function Metrica({
  titulo,
  valor,
  sub,
  icono,
}: {
  titulo: string;
  valor: string;
  sub?: string;
  icono: NombreIcono;
}) {
  const { colores } = useTema();
  return (
    <View
      style={[
        styles.metrica,
        {
          backgroundColor: colores.superficie,
          borderColor: colores.borde,
          ...sombraTarjeta(colores),
        },
      ]}
    >
      <View style={[styles.metricaIcono, { backgroundColor: colores.primarioSuave }]}>
        <MaterialIcons name={icono} size={17} color={colores.primario} />
      </View>
      <Text style={[styles.metricaTitulo, { color: colores.textoSuave }]} numberOfLines={1}>
        {titulo}
      </Text>
      <Text
        style={[styles.metricaValor, { color: colores.texto }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
        {valor}
      </Text>
      {sub ? (
        <Text style={[styles.metricaSub, { color: colores.textoSuave }]} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

function BarraPago({
  etiqueta,
  monto,
  total,
  simbolo,
  color,
  icono,
}: {
  etiqueta: string;
  monto: number;
  total: number;
  simbolo: string;
  color: string;
  icono: NombreIcono;
}) {
  const { colores } = useTema();
  const pct = total > 0 ? Math.round((monto / total) * 100) : 0;
  return (
    <View style={{ gap: 5 }}>
      <View style={styles.barraCabecera}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MaterialIcons name={icono} size={15} color={color} />
          <Text style={[styles.barraEtiqueta, { color: colores.texto }]}>{etiqueta}</Text>
        </View>
        <Text style={[styles.barraMonto, { color: colores.texto }]}>
          {formatearDinero(monto, simbolo)}
        </Text>
      </View>
      <View style={[styles.barraPista, { backgroundColor: colores.superficieSuave }]}>
        <View
          style={[
            styles.barraRelleno,
            {
              width: `${pct}%` as `${number}%`,
              backgroundColor: color,
            },
          ]}
        />
      </View>
      <Text style={[styles.barraPct, { color: colores.textoSuave }]}>
        {pct}% del total
      </Text>
    </View>
  );
}

export default function ComprasReportesScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz>>();
  const usuario = useSesion((s) => s.usuario);
  const mostrarAviso = useAvisos((s) => s.mostrar);
  const iniciarBorrador = useCompraBorrador((s) => s.iniciar);

  const [compras, setCompras] = useState<Compra[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [cargando, setCargando] = useState(true);
  const filtroFecha = useFiltroFechaCompras(mostrarAviso);

  const cargar = useCallback(async () => {
    try {
      const [lista, conf] = await Promise.all([listarCompras(db), obtenerSettings(db)]);
      setCompras(lista);
      setSettings(conf);
    } catch {
      mostrarAviso('Error', 'No se pudieron cargar los reportes de compras.');
    } finally {
      setCargando(false);
    }
  }, [db, mostrarAviso]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar])
  );

  const simbolo = settings?.simboloMoneda ?? '$';
  const esAdmin = usuario?.rol === 'admin';

  const comprasPeriodo = useMemo(
    () => filtrarPorRangoFecha(compras, filtroFecha.rango),
    [compras, filtroFecha.rango]
  );

  const datos = useMemo(() => {
    const activas = comprasPeriodo.filter((compra) => compra.deletedAt === null);
    const anuladas = comprasPeriodo.length - activas.length;
    const totalComprado = activas.reduce((suma, compra) => suma + compra.total, 0);
    const ahora = new Date();
    const delMes = activas.filter((compra) => {
      const fecha = new Date(compra.fecha);
      return (
        fecha.getFullYear() === ahora.getFullYear() && fecha.getMonth() === ahora.getMonth()
      );
    });
    const totalMes = delMes.reduce((suma, compra) => suma + compra.total, 0);
    const totalEfectivo = activas.reduce((suma, compra) => suma + compra.montoEfectivo, 0);
    const totalDigital = activas.reduce((suma, compra) => suma + compra.montoDigital, 0);
    const mixtas = activas.filter((compra) => compra.formaPago === 'mixto');
    const totalMixto = mixtas.reduce((suma, compra) => suma + compra.total, 0);
    const efectivoMixto = mixtas.reduce((suma, compra) => suma + compra.montoEfectivo, 0);
    const digitalMixto = mixtas.reduce((suma, compra) => suma + compra.montoDigital, 0);
    const ticketPromedio = activas.length > 0 ? totalComprado / activas.length : 0;

    const porProducto = new Map<string, { nombre: string; cantidad: number; total: number }>();
    for (const compra of activas) {
      for (const item of compra.items) {
        const clave =
          item.productoId !== null ? `p:${item.productoId}` : `n:${item.nombre}`;
        const actual = porProducto.get(clave) ?? {
          nombre: item.nombre,
          cantidad: 0,
          total: 0,
        };
        actual.cantidad += item.cantidad;
        actual.total += item.subtotal;
        porProducto.set(clave, actual);
      }
    }
    const topProductos = [...porProducto.values()]
      .sort((a, b) => b.cantidad - a.cantidad)
      .slice(0, 5);

    return {
      cantidadActivas: activas.length,
      anuladas,
      totalComprado,
      cantidadMes: delMes.length,
      totalMes,
      totalEfectivo,
      totalDigital,
      cantidadMixtas: mixtas.length,
      totalMixto,
      efectivoMixto,
      digitalMixto,
      ticketPromedio,
      topProductos,
    };
  }, [comprasPeriodo]);

  const filtro = filtroFecha.filtro;
  const metricaTitulo =
    filtro === 'todas'
      ? 'Compras del mes'
      : filtro === 'hoy'
        ? 'Compras de hoy'
        : filtro === 'semana'
          ? 'Compras de la semana'
          : filtro === 'mes'
            ? 'Compras del mes'
            : filtro === 'fecha'
              ? 'Compras del día'
              : 'Compras del rango';
  const metricaCantidad = filtro === 'todas' ? datos.cantidadMes : datos.cantidadActivas;
  const metricaTotal = filtro === 'todas' ? datos.totalMes : datos.totalComprado;

  function nuevaCompra() {
    iniciarBorrador();
    navigation.navigate('ComprasNueva');
  }

  if (!esAdmin) {
    return (
      <Pantalla>
        <Encabezado
          titulo="Reportes de compras"
          onAtras={() => navigation.goBack()}
        />
        <Superficie>
          <View style={{ padding: spacing.md }}>
            <Tarjeta>
              <Text style={[estilosCompras.vacio, { color: colores.textoSuave }]}>
                Esta sección solo está disponible para administradores.
              </Text>
            </Tarjeta>
          </View>
        </Superficie>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado
        titulo="Reportes de compras"
        subtitulo="Información de tus compras"
        onAtras={() => navigation.goBack()}
      />
      <Superficie>
        {cargando && !settings ? (
          <EstadoCarga />
        ) : (
          <>
            {compras.length > 0 ? <FiltroFechaCompras control={filtroFecha} /> : null}
            <ScrollView
              contentContainerStyle={[
                estilosCompras.contenido,
                compras.length > 0 && { paddingTop: spacing.sm },
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {compras.length === 0 ? (
                <>
                  <Tarjeta>
                    <ListaVacia
                      emoji="📊"
                      titulo="Sin datos de compras"
                      subtitulo="Registra tu primera compra para ver el resumen y los productos más comprados."
                    />
                  </Tarjeta>
                  <Boton
                    titulo="Nueva compra"
                    icono="add-shopping-cart"
                    onPress={nuevaCompra}
                  />
                </>
              ) : datos.cantidadActivas === 0 ? (
                <>
                  <Tarjeta>
                    <ListaVacia
                      emoji="🔎"
                      titulo="Sin compras en este período"
                      subtitulo="Prueba con otro filtro o selecciona Todas."
                    />
                  </Tarjeta>
                  {datos.anuladas > 0 ? (
                    <NotaCompras
                      texto={`${datos.anuladas} compra(s) anulada(s) del período no se incluyen en los totales.`}
                    />
                  ) : null}
                  <Boton
                    titulo="Nueva compra"
                    icono="add-shopping-cart"
                    variante="secundario"
                    onPress={nuevaCompra}
                  />
                </>
              ) : (
                <>
                <Gradiente
                  colores={gradientes.cta}
                  inicio={{ x: 0, y: 0 }}
                  fin={{ x: 1, y: 1 }}
                  estilo={styles.hero}
                >
                  <View style={styles.heroIcono}>
                    <MaterialIcons name="bar-chart" size={22} color="#FFFFFF" />
                  </View>
                  <Text style={styles.heroEtiqueta}>Total comprado</Text>
                  <Text
                    style={styles.heroValor}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.6}
                  >
                    {formatearDinero(datos.totalComprado, simbolo)}
                  </Text>
                  <Text style={styles.heroMeta}>
                    {datos.cantidadActivas}{' '}
                    {datos.cantidadActivas === 1 ? 'compra activa' : 'compras activas'}
                  </Text>
                </Gradiente>

                <View style={styles.metricasFila}>
                  <Metrica
                    titulo={metricaTitulo}
                    valor={String(metricaCantidad)}
                    sub={formatearDinero(metricaTotal, simbolo)}
                    icono="calendar-month"
                  />
                  <Metrica
                    titulo="Ticket promedio"
                    valor={formatearDinero(datos.ticketPromedio, simbolo)}
                    icono="receipt-long"
                  />
                </View>

                <Tarjeta estilo={{ gap: spacing.md }}>
                  <Text style={[styles.tarjetaTitulo, { color: colores.texto }]}>
                    Por método de pago
                  </Text>
                  <BarraPago
                    etiqueta="Efectivo"
                    monto={datos.totalEfectivo}
                    total={datos.totalComprado}
                    simbolo={simbolo}
                    color={colores.primario}
                    icono="payments"
                  />
                  <BarraPago
                    etiqueta="Transferencia"
                    monto={datos.totalDigital}
                    total={datos.totalComprado}
                    simbolo={simbolo}
                    color={colores.info}
                    icono="credit-card"
                  />
                  {datos.cantidadMixtas > 0 ? (
                    <View
                      style={[
                        styles.mixtoResumen,
                        {
                          backgroundColor: colores.superficieSuave,
                          borderColor: colores.borde,
                        },
                      ]}
                    >
                      <View style={styles.mixtoResumenCabecera}>
                        <View style={styles.mixtoResumenEtiquetaFila}>
                          <MaterialIcons
                            name="swap-horiz"
                            size={15}
                            color={colores.primario}
                          />
                          <Text
                            style={[styles.mixtoResumenTitulo, { color: colores.texto }]}
                            numberOfLines={1}
                          >
                            {datos.cantidadMixtas}{' '}
                            {datos.cantidadMixtas === 1
                              ? 'compra mixta'
                              : 'compras mixtas'}
                          </Text>
                        </View>
                        <Text style={[styles.mixtoResumenTotal, { color: colores.texto }]}>
                          {formatearDinero(datos.totalMixto, simbolo)}
                        </Text>
                      </View>
                      <Text
                        style={[styles.mixtoResumenDetalle, { color: colores.textoSuave }]}
                      >
                        {formatearDinero(datos.efectivoMixto, simbolo)} en efectivo ·{' '}
                        {formatearDinero(datos.digitalMixto, simbolo)} por transferencia
                      </Text>
                    </View>
                  ) : null}
                </Tarjeta>

                <Tarjeta estilo={{ gap: spacing.sm }}>
                  <Text style={[styles.tarjetaTitulo, { color: colores.texto }]}>
                    Productos más comprados
                  </Text>
                  {datos.topProductos.map((producto, indice) => (
                    <View key={`${producto.nombre}-${indice}`} style={styles.topFila}>
                      <View
                        style={[
                          styles.topPos,
                          {
                            backgroundColor:
                              indice === 0 ? colores.primario : colores.superficieSuave,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.topPosTexto,
                            { color: indice === 0 ? '#FFFFFF' : colores.textoSuave },
                          ]}
                        >
                          {indice + 1}
                        </Text>
                      </View>
                      <Text
                        style={[styles.topNombre, { color: colores.texto }]}
                        numberOfLines={1}
                      >
                        {producto.nombre}
                      </Text>
                      <Text style={[styles.topCant, { color: colores.textoSuave }]}>
                        {producto.cantidad} uds
                      </Text>
                      <Text style={[styles.topMonto, { color: colores.texto }]}>
                        {formatearDinero(producto.total, simbolo)}
                      </Text>
                    </View>
                  ))}
                </Tarjeta>

                {datos.anuladas > 0 ? (
                  <NotaCompras
                    texto={`${datos.anuladas} compra(s) anulada(s) del período no se incluyen en los totales.`}
                  />
                ) : null}
                </>
              )}
            </ScrollView>
          </>
        )}
      </Superficie>
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: radius.accion,
    padding: spacing.md,
    minHeight: 150,
    justifyContent: 'flex-end',
  },
  heroIcono: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEtiqueta: {
    fontSize: typography.micro,
    fontFamily: fuentes.medium,
    color: 'rgba(255,255,255,0.78)',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  heroValor: {
    fontSize: typography.display,
    fontFamily: fuentes.display,
    color: '#FFFFFF',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  heroMeta: {
    fontSize: typography.micro,
    fontFamily: fuentes.regular,
    color: 'rgba(255,255,255,0.82)',
    marginTop: 2,
  },

  metricasFila: { flexDirection: 'row', gap: spacing.sm },
  metrica: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: radius.tarjeta,
    padding: spacing.sm + 2,
    gap: 3,
  },
  metricaIcono: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
  },
  metricaTitulo: {
    fontSize: 10.5,
    fontFamily: fuentes.medium,
  },
  metricaValor: {
    fontSize: typography.destacado,
    fontFamily: fuentes.display,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  metricaSub: {
    fontSize: 10.5,
    fontFamily: fuentes.regular,
  },

  tarjetaTitulo: {
    fontSize: typography.cuerpo,
    fontFamily: fuentes.semibold,
    letterSpacing: -0.1,
  },
  mixtoResumen: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: 4,
  },
  mixtoResumenCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  mixtoResumenEtiquetaFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  mixtoResumenTitulo: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.medium,
  },
  mixtoResumenTotal: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    fontVariant: ['tabular-nums'],
  },
  mixtoResumenDetalle: {
    fontSize: 10.5,
    fontFamily: fuentes.regular,
    lineHeight: 15,
    fontVariant: ['tabular-nums'],
  },

  barraCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  barraEtiqueta: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.medium,
  },
  barraMonto: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    fontVariant: ['tabular-nums'],
  },
  barraPista: {
    height: 8,
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  barraRelleno: {
    height: '100%',
    borderRadius: radius.full,
  },
  barraPct: {
    fontSize: 10.5,
    fontFamily: fuentes.regular,
  },

  topFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 4,
  },
  topPos: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topPosTexto: {
    fontSize: 11,
    fontFamily: fuentes.semibold,
  },
  topNombre: {
    flex: 1,
    minWidth: 0,
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.medium,
  },
  topCant: {
    fontSize: 11,
    fontFamily: fuentes.medium,
    fontVariant: ['tabular-nums'],
  },
  topMonto: {
    minWidth: 74,
    textAlign: 'right',
    fontSize: 11.5,
    fontFamily: fuentes.semibold,
    fontVariant: ['tabular-nums'],
  },
});

import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  anularMovimientoCapital,
  calcularCapitalLocal,
  evolucionCapital,
  listarMovimientosCapital,
  type MovimientoCapital,
  type PuntoEvolucion,
  type ResumenCapital,
} from '../db/repos/capital';
import { obtenerSettings } from '../db/repos/settings';
import { type Settings } from '../types';
import { useAvisos } from '../store/avisos';
import { useSesion } from '../store/sesion';
import { useSync } from '../store/sync';
import { useTema } from '../store/tema';
import {
  Boton,
  Campo,
  Chip,
  ConfirmarModal,
  Encabezado,
  EstadoCarga,
  Gradiente,
  Hoja,
  ListaVacia,
  Pantalla,
  Superficie,
  Tarjeta,
  type NombreIcono,
} from '../components/UI';
import { Barras } from '../components/Graficos';
import {
  fuentes,
  gradientes,
  radius,
  spacing,
  typography,
  type PaletaColores,
} from '../theme';
import { formatearDinero, formatoFechaHora } from '../utils/fechas';
import {
  PERIODOS_CAPITAL,
  fechaATexto,
  nombreMovimiento,
  rangoPeriodoCapital,
  rangoPersonalizadoCapital,
  type PeriodoCapital,
} from '../utils/capital';
import type { ParamListRaiz, ParamListTabs } from '../navigation';

function iconoTipo(tipo: string): NombreIcono {
  if (tipo === 'entrada') return 'arrow-downward';
  if (tipo === 'retiro') return 'arrow-upward';
  return 'remove-circle-outline';
}

function colorTipo(tipo: string, colores: PaletaColores): string {
  if (tipo === 'entrada') return colores.exito;
  if (tipo === 'retiro') return colores.info;
  return colores.textoSuave;
}

function firma(tipo: string): string {
  return tipo === 'entrada' ? '+' : '−';
}

function etiquetaDia(dia: string): string {
  // dia es AAAA-MM-DD en hora local.
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

export default function CapitalScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz & ParamListTabs>>();
  const usuario = useSesion((s) => s.usuario);
  const pendientes = useSync((s) => s.pendientes);
  const mostrarAviso = useAvisos((s) => s.mostrar);

  const [periodo, setPeriodo] = useState<PeriodoCapital>('mes');
  const [personalizado, setPersonalizado] = useState(() => {
    const hoy = fechaATexto(new Date().toISOString());
    return { desde: hoy, hasta: hoy };
  });
  const [desdeTexto, setDesdeTexto] = useState(personalizado.desde);
  const [hastaTexto, setHastaTexto] = useState(personalizado.hasta);

  const [resumen, setResumen] = useState<ResumenCapital | null>(null);
  const [movimientos, setMovimientos] = useState<MovimientoCapital[]>([]);
  const [evolucion, setEvolucion] = useState<PuntoEvolucion[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [cargando, setCargando] = useState(true);
  const [oculto, setOculto] = useState(false);
  const [detalle, setDetalle] = useState<MovimientoCapital | null>(null);
  const [porAnular, setPorAnular] = useState<MovimientoCapital | null>(null);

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
      const [conf, cap, movs, evo] = await Promise.all([
        obtenerSettings(db),
        calcularCapitalLocal(db),
        listarMovimientosCapital(db, desde, hasta),
        evolucionCapital(db, desde, hasta),
      ]);
      setSettings(conf);
      setResumen(cap);
      setMovimientos(movs);
      setEvolucion(evo);
    } catch {
      mostrarAviso('Error', 'No se pudo calcular el capital del negocio.');
    } finally {
      setCargando(false);
    }
  }, [db, desde, hasta, mostrarAviso]);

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

  async function confirmarAnulacion() {
    if (!porAnular) return;
    try {
      await anularMovimientoCapital(db, porAnular.id);
      setPorAnular(null);
      setDetalle(null);
      await cargar();
    } catch {
      setPorAnular(null);
      mostrarAviso('Error', 'No se pudo anular el movimiento.');
    }
  }

  const simbolo = settings?.simboloMoneda ?? '$';
  const esAdmin = usuario?.rol === 'admin';
  const ver = (monto: number) => (oculto ? '••••••' : formatearDinero(monto, simbolo));
  const verCompacto = (monto: number) => (oculto ? '••••' : formatearDinero(monto, simbolo));

  const ultimoPunto = evolucion.length > 0 ? evolucion[evolucion.length - 1] : null;
  const serie = evolucion.slice(-14);
  const serieVacia =
    serie.length === 0 ||
    serie.every((punto) => punto.efectivo === 0 && punto.digital === 0);

  if (!esAdmin) {
    return (
      <Pantalla>
        <Encabezado titulo="Capital del negocio" onAtras={() => navigation.goBack()} />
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
        titulo="Capital del negocio"
        subtitulo="Conoce cuánto vale realmente tu negocio"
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
        <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
          {/* Tarjeta principal */}
          <Gradiente colores={gradientes.cta} estilo={styles.hero}>
            <View pointerEvents="none" style={styles.heroBrilloUno} />
            <View pointerEvents="none" style={styles.heroBrilloDos} />

            <View style={styles.heroCabecera}>
              <View style={styles.heroEtiquetaFila}>
                <View style={styles.heroIconoChip}>
                  <MaterialIcons name="account-balance-wallet" size={19} color="#FFFFFF" />
                </View>
                <Text style={styles.heroEtiqueta}>CAPITAL TOTAL DEL NEGOCIO</Text>
              </View>
              <Pressable
                onPress={() => setOculto((v) => !v)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={oculto ? 'Mostrar importes' : 'Ocultar importes'}
                style={({ pressed }) => [styles.heroOjo, pressed && { opacity: 0.6 }]}
              >
                <MaterialIcons
                  name={oculto ? 'visibility-off' : 'visibility'}
                  size={19}
                  color="#FFFFFF"
                />
              </Pressable>
            </View>

            <Text style={styles.heroValor} numberOfLines={1} adjustsFontSizeToFit>
              {cargando && !resumen ? '—' : ver(resumen?.capitalTotal ?? 0)}
            </Text>
            <Text style={styles.heroSub}>
              Valor comercial estimado · no es beneficio neto ni valoración contable
            </Text>

            <View style={styles.heroDesglose}>
              <View style={styles.heroDesgloseItem}>
                <View style={styles.heroDesgloseIcono}>
                  <MaterialIcons name="payments" size={15} color="#FFFFFF" />
                </View>
                <Text style={styles.heroDesgloseLabel}>Efectivo</Text>
                <Text style={styles.heroDesgloseValor} numberOfLines={1} adjustsFontSizeToFit>
                  {verCompacto(resumen?.efectivo ?? 0)}
                </Text>
              </View>
              <View style={styles.heroDesgloseItem}>
                <View style={styles.heroDesgloseIcono}>
                  <MaterialIcons name="credit-card" size={15} color="#FFFFFF" />
                </View>
                <Text style={styles.heroDesgloseLabel}>Tarjetas{'\n'}y cuentas</Text>
                <Text style={styles.heroDesgloseValor} numberOfLines={1} adjustsFontSizeToFit>
                  {verCompacto(resumen?.digital ?? 0)}
                </Text>
              </View>
              <View style={styles.heroDesgloseItem}>
                <View style={styles.heroDesgloseIcono}>
                  <MaterialIcons name="inventory-2" size={15} color="#FFFFFF" />
                </View>
                <Text style={styles.heroDesgloseLabel}>Inventario</Text>
                <Text style={styles.heroDesgloseValor} numberOfLines={1} adjustsFontSizeToFit>
                  {verCompacto(resumen?.valorVenta ?? 0)}
                </Text>
              </View>
            </View>
          </Gradiente>

          {pendientes > 0 ? (
            <Tarjeta>
              <Text style={[styles.avisoTexto, { color: colores.textoSuave }]}>
                Hay {pendientes} operación(es) pendiente(s) de sincronizar. Los importes
                mostrados son los de este dispositivo.
              </Text>
            </Tarjeta>
          ) : null}

          {/* Composición del capital */}
          <View style={styles.filaTarjetas}>
            <View style={styles.colTarjeta}>
              <Tarjeta
                onPress={() => navigation.navigate('CapitalDetalle', { tipo: 'efectivo' })}
                estilo={[
                  styles.tarjetaComp,
                  { backgroundColor: colores.exitoSuave, borderColor: colores.exitoSuave },
                ]}
              >
                <View style={[styles.compIconoCirculo, { backgroundColor: colores.exito }]}>
                  <MaterialIcons name="payments" size={22} color="#FFFFFF" />
                </View>
                <Text style={[styles.compTitulo, styles.compCentrado, { color: colores.textoSuave }]}>Efectivo</Text>
                <Text
                  style={[styles.compMonto, styles.compCentrado, { color: colores.texto }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {verCompacto(resumen?.efectivo ?? 0)}
                </Text>
                <Text style={[styles.compSub, styles.compCentrado, { color: colores.textoSuave }]}>
                  Disponible en caja
                </Text>
              </Tarjeta>
            </View>
            <View style={styles.colTarjeta}>
              <Tarjeta
                onPress={() => navigation.navigate('CapitalDetalle', { tipo: 'digital' })}
                estilo={[
                  styles.tarjetaComp,
                  { backgroundColor: colores.infoSuave, borderColor: colores.infoSuave },
                ]}
              >
                <View style={[styles.compIconoCirculo, { backgroundColor: colores.info }]}>
                  <MaterialIcons name="credit-card" size={22} color="#FFFFFF" />
                </View>
                <Text style={[styles.compTitulo, styles.compCentrado, { color: colores.textoSuave }]}>
                  Tarjetas y cuentas
                </Text>
                <Text
                  style={[styles.compMonto, styles.compCentrado, { color: colores.texto }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {verCompacto(resumen?.digital ?? 0)}
                </Text>
                <Text style={[styles.compSub, styles.compCentrado, { color: colores.textoSuave }]}>
                  Cobros electrónicos
                </Text>
              </Tarjeta>
            </View>
          </View>

          <Tarjeta
            onPress={() => navigation.navigate('CapitalDetalle', { tipo: 'inventario' })}
            estilo={[
              styles.tarjetaInventario,
              { backgroundColor: colores.primarioSuave, borderColor: colores.primarioSuave },
            ]}
          >
            <View style={styles.inventarioFila}>
              <View style={[styles.compIconoCirculo, { backgroundColor: colores.primario }]}>
                <MaterialIcons name="inventory-2" size={22} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.compTitulo, { color: colores.textoSuave }]}>
                  Inventario a precio de venta
                </Text>
                <Text
                  style={[styles.compMonto, { color: colores.texto }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {verCompacto(resumen?.valorVenta ?? 0)}
                </Text>
                <Text style={[styles.compSub, { color: colores.textoSuave }]}>
                  Costo: {verCompacto(resumen?.valorCosto ?? 0)} · {resumen?.productosConStock ?? 0}{' '}
                  producto(s)
                </Text>
              </View>
              <MaterialIcons name="chevron-right" size={22} color={colores.primario} />
            </View>
          </Tarjeta>

          <Boton
            titulo="Agregar movimiento"
            icono="add"
            tamanio="lg"
            onPress={() => navigation.navigate('MovimientoCapital')}
          />

          {/* Período */}
          <View style={styles.periodoCabecera}>
            <Text style={[styles.seccion, { color: colores.texto }]}>Movimientos de capital</Text>
          </View>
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

          {/* Historial */}
          <Tarjeta>
            {cargando && !resumen ? (
              <EstadoCarga />
            ) : movimientos.length === 0 ? (
              <ListaVacia
                emoji="💸"
                titulo="Sin movimientos en este período"
                subtitulo="Registra una inyección o extracción de efectivo."
              />
            ) : (
              movimientos.map((mov, indice) => {
                const color = colorTipo(mov.tipo, colores);
                return (
                  <Pressable
                    key={mov.uuid}
                    onPress={() => setDetalle(mov)}
                    style={({ pressed }) => [
                      styles.movFila,
                      indice > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colores.borde },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <View style={[styles.movIcono, { backgroundColor: `${color}1F` }]}>
                      <MaterialIcons name={iconoTipo(mov.tipo)} size={19} color={color} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.movNombre, { color: colores.texto }]} numberOfLines={1}>
                        {nombreMovimiento(mov.tipo)}
                      </Text>
                      <Text style={[styles.movDetalle, { color: colores.textoSuave }]} numberOfLines={1}>
                        {formatoFechaHora(mov.createdAt)}
                        {mov.descripcion ? ` · ${mov.descripcion}` : ''}
                      </Text>
                      {mov.usuarioNombre ? (
                        <Text style={[styles.movUsuario, { color: colores.textoSuave }]} numberOfLines={1}>
                          por {mov.usuarioNombre}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[styles.movMonto, { color }]} numberOfLines={1} adjustsFontSizeToFit>
                      {firma(mov.tipo)}{verCompacto(mov.monto)}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </Tarjeta>

          {/* Evolución */}
          <Tarjeta>
            <View style={styles.tarjetaCabecera}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.tarjetaTitulo, { color: colores.texto }]}>Evolución del capital líquido</Text>
                <Text style={[styles.tarjetaSub, { color: colores.textoSuave }]}>
                  Efectivo + tarjetas y cuentas por día
                </Text>
              </View>
              <MaterialIcons name="show-chart" size={20} color={colores.primario} />
            </View>

            {serieVacia ? (
              <Text style={[styles.sinDatos, { color: colores.textoSuave }]}>
                Todavía no hay datos suficientes para este período.
              </Text>
            ) : (
              <>
                <Barras
                  datos={serie.map((punto) => ({
                    etiqueta: etiquetaDia(punto.dia),
                    valor: Math.max(0, punto.efectivo + punto.digital),
                  }))}
                  alto={108}
                />
                <View style={styles.leyendaEvolucion}>
                  <View style={styles.leyendaItem}>
                    <View style={[styles.leyendaPunto, { backgroundColor: colores.exito }]} />
                    <Text style={[styles.leyendaTexto, { color: colores.textoSuave }]}>
                      Efectivo {verCompacto(ultimoPunto?.efectivo ?? 0)}
                    </Text>
                  </View>
                  <View style={styles.leyendaItem}>
                    <View style={[styles.leyendaPunto, { backgroundColor: colores.info }]} />
                    <Text style={[styles.leyendaTexto, { color: colores.textoSuave }]}>
                      Digital {verCompacto(ultimoPunto?.digital ?? 0)}
                    </Text>
                  </View>
                </View>
              </>
            )}
            <Text style={[styles.nota, { color: colores.textoSuave }]}>
              El inventario no se incluye en la evolución porque su valor histórico no se
              almacena. La cifra superior no es una valoración contable certificada.
            </Text>
          </Tarjeta>
        </ScrollView>
      </Superficie>

      {/* Detalle del movimiento */}
      <Hoja
        visible={detalle !== null}
        onCerrar={() => setDetalle(null)}
        titulo="Detalle del movimiento"
        subtitulo={detalle ? nombreMovimiento(detalle.tipo) : undefined}
        pie={
          detalle ? (
            <View style={styles.pieFila}>
              <Boton
                titulo="Editar"
                icono="edit"
                variante="secundario"
                tamanio="sm"
                estilo={{ flex: 1 }}
                onPress={() => {
                  const id = detalle.id;
                  setDetalle(null);
                  navigation.navigate('MovimientoCapital', { movimientoId: id });
                }}
              />
              <Boton
                titulo="Anular"
                icono="delete-outline"
                variante="peligro"
                tamanio="sm"
                estilo={{ flex: 1 }}
                onPress={() => {
                  setPorAnular(detalle);
                  setDetalle(null);
                }}
              />
            </View>
          ) : undefined
        }
      >
        {detalle ? (
          <View>
            <FilaDetalle etiqueta="Tipo" valor={nombreMovimiento(detalle.tipo)} colores={colores} />
            <FilaDetalle
              etiqueta="Monto"
              valor={ver(detalle.monto)}
              colores={colores}
              resaltado
            />
            <FilaDetalle etiqueta="Fecha y hora" valor={formatoFechaHora(detalle.createdAt)} colores={colores} />
            <FilaDetalle etiqueta="Descripción" valor={detalle.descripcion || 'Sin descripción'} colores={colores} />
            <FilaDetalle
              etiqueta="Registrado por"
              valor={detalle.usuarioNombre ?? 'Usuario del dispositivo'}
              colores={colores}
            />
            <Text style={[styles.nota, { color: colores.textoSuave }]}>
              Anular conserva el registro histórico (borrado lógico) y no elimina las ventas
              ni los cierres.
            </Text>
          </View>
        ) : null}
      </Hoja>

      <ConfirmarModal
        visible={porAnular !== null}
        onCerrar={() => setPorAnular(null)}
        onConfirmar={() => void confirmarAnulacion()}
        titulo="Anular movimiento"
        mensaje={`¿Anular "${porAnular ? nombreMovimiento(porAnular.tipo) : ''}" de ${ver(
          porAnular?.monto ?? 0
        )}? El registro se conservará en el historial.`}
        textoConfirmar="Anular"
        peligro
      />
    </Pantalla>
  );
}

function FilaDetalle({
  etiqueta,
  valor,
  colores,
  resaltado,
}: {
  etiqueta: string;
  valor: string;
  colores: PaletaColores;
  resaltado?: boolean;
}) {
  return (
    <View
      style={[
        styles.detalleFila,
        resaltado && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderColor: colores.borde,
          paddingVertical: spacing.sm,
        },
      ]}
    >
      <Text style={[styles.detalleEtiqueta, { color: colores.textoSuave }]}>{etiqueta}</Text>
      <Text
        style={[
          styles.detalleValor,
          { color: colores.texto, fontFamily: resaltado ? fuentes.bold : fuentes.semibold },
        ]}
        numberOfLines={2}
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

  hero: {
    borderRadius: 24,
    padding: spacing.lg,
    gap: spacing.sm,
    overflow: 'hidden',
  },
  heroBrilloUno: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.08)',
    top: -80,
    right: -60,
  },
  heroBrilloDos: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.05)',
    bottom: -70,
    left: -40,
  },
  heroCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroEtiquetaFila: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  heroIconoChip: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEtiqueta: {
    flex: 1,
    fontSize: typography.micro,
    fontFamily: fuentes.semibold,
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 0.6,
  },
  heroOjo: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroValor: {
    fontSize: 40,
    fontFamily: fuentes.display,
    color: '#FFFFFF',
    letterSpacing: -1.2,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  heroSub: { fontSize: typography.micro, fontFamily: fuentes.regular, color: 'rgba(255,255,255,0.75)' },
  heroDesglose: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  heroDesgloseItem: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
    gap: 3,
    backgroundColor: 'rgba(255,255,255,0.13)',
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  heroDesgloseIcono: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroDesgloseLabel: {
    fontSize: 10,
    fontFamily: fuentes.medium,
    color: 'rgba(255,255,255,0.82)',
    textAlign: 'center',
    minHeight: 24,
  },
  heroDesgloseValor: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.bold,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },

  avisoTexto: { fontSize: typography.cuerpoChico, fontFamily: fuentes.regular, lineHeight: 19 },

  filaTarjetas: { flexDirection: 'row', gap: spacing.md },
  colTarjeta: { flex: 1 },
  tarjetaComp: {
    minHeight: 162,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
    gap: 4,
  },
  compCentrado: { textAlign: 'center', alignSelf: 'stretch' },
  compIconoCirculo: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compTitulo: { fontSize: typography.micro, fontFamily: fuentes.medium },
  compMonto: {
    fontSize: typography.subtitulo,
    fontFamily: fuentes.display,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  compSub: { fontSize: typography.micro, fontFamily: fuentes.regular },
  tarjetaInventario: { padding: spacing.md },
  inventarioFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },

  periodoCabecera: { paddingHorizontal: 2 },
  seccion: { fontSize: typography.destacado, fontFamily: fuentes.display, letterSpacing: -0.3 },
  chipsFila: { flexDirection: 'row', gap: spacing.xs, paddingVertical: 2, paddingRight: spacing.md },
  rangoFila: { flexDirection: 'row', gap: spacing.sm },

  movFila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 11 },
  movIcono: { width: 38, height: 38, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  movNombre: { fontSize: typography.cuerpo, fontFamily: fuentes.semibold },
  movDetalle: { fontSize: typography.micro, fontFamily: fuentes.regular, marginTop: 2 },
  movUsuario: { fontSize: 10, fontFamily: fuentes.regular, marginTop: 1 },
  movMonto: { fontSize: typography.cuerpo, fontFamily: fuentes.bold, fontVariant: ['tabular-nums'], maxWidth: 110, textAlign: 'right' },

  tarjetaCabecera: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.sm },
  tarjetaTitulo: { fontSize: typography.destacado, fontFamily: fuentes.display, letterSpacing: -0.3 },
  tarjetaSub: { fontSize: typography.cuerpoChico, fontFamily: fuentes.regular, marginTop: 2 },
  leyendaEvolucion: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.sm, justifyContent: 'center' },
  leyendaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  leyendaPunto: { width: 9, height: 9, borderRadius: radius.full },
  leyendaTexto: { fontSize: typography.micro, fontFamily: fuentes.medium },
  nota: { fontSize: 11, fontFamily: fuentes.regular, lineHeight: 16, marginTop: spacing.sm },

  detalleFila: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 9 },
  detalleEtiqueta: { fontSize: typography.cuerpoChico, fontFamily: fuentes.medium, flexShrink: 0 },
  detalleValor: { fontSize: typography.cuerpo, textAlign: 'right', flex: 1 },
  pieFila: { flexDirection: 'row', gap: spacing.md },
});

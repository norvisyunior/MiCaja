import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { anularCompra, listarCompras } from '../db/repos/compras';
import { obtenerSettings } from '../db/repos/settings';
import type { Compra, Settings } from '../types';
import { useAvisos } from '../store/avisos';
import { useCompraBorrador } from '../store/compraBorrador';
import { useSesion } from '../store/sesion';
import { useTema } from '../store/tema';
import {
  Badge,
  Boton,
  Campo,
  ConfirmarModal,
  Encabezado,
  EstadoCarga,
  Hoja,
  ListaVacia,
  Pantalla,
  Superficie,
  Tarjeta,
} from '../components/UI';
import { estilosCompras } from '../components/ComprasUI';
import {
  FiltroFechaCompras,
  useFiltroFechaCompras,
} from '../components/FiltroFechaCompras';
import { fuentes, radius, spacing, typography } from '../theme';
import { formatearDinero, formatoFechaHora } from '../utils/fechas';
import {
  ETIQUETAS_FORMA_PAGO_COMPRA,
  MAX_MOTIVO_COMPRA,
  mensajeErrorCompra,
} from '../utils/compra';
import { filtrarPorRangoFecha } from '../utils/filtroFecha';
import type { ParamListRaiz } from '../navigation';

export default function ComprasHistorialScreen() {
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

  const [anularHoja, setAnularHoja] = useState<Compra | null>(null);
  const [motivo, setMotivo] = useState('');
  const [confirmarAnulacion, setConfirmarAnulacion] = useState(false);
  const [anulando, setAnulando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [lista, conf] = await Promise.all([listarCompras(db), obtenerSettings(db)]);
      setCompras(lista);
      setSettings(conf);
    } catch {
      mostrarAviso('Error', 'No se pudieron cargar las compras.');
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

  const comprasFiltradas = useMemo(
    () => filtrarPorRangoFecha(compras, filtroFecha.rango),
    [compras, filtroFecha.rango]
  );

  const totalFiltrado = useMemo(
    () =>
      comprasFiltradas
        .filter((compra) => compra.deletedAt === null)
        .reduce((suma, compra) => suma + compra.total, 0),
    [comprasFiltradas]
  );

  function abrirAnulacion(compra: Compra) {
    setMotivo('');
    setConfirmarAnulacion(false);
    setAnularHoja(compra);
  }

  function cerrarAnulacion() {
    if (anulando) return;
    setAnularHoja(null);
    setConfirmarAnulacion(false);
    setMotivo('');
  }

  function pedirConfirmacionAnulacion() {
    if (!anularHoja) return;
    if (motivo.trim().length > MAX_MOTIVO_COMPRA) {
      mostrarAviso(
        'Motivo inválido',
        `El motivo no puede superar los ${MAX_MOTIVO_COMPRA} caracteres.`
      );
      return;
    }
    setConfirmarAnulacion(true);
  }

  async function ejecutarAnulacion() {
    const compra = anularHoja;
    if (!compra || anulando) return;
    setAnulando(true);
    try {
      await anularCompra(db, compra.id, usuario?.id ?? 0, motivo.trim() || null);
      setConfirmarAnulacion(false);
      setAnularHoja(null);
      setMotivo('');
      await cargar();
    } catch (e) {
      const codigo = e instanceof Error ? e.message : '';
      const { titulo, mensaje } = mensajeErrorCompra(codigo);
      setConfirmarAnulacion(false);
      setAnularHoja(null);
      setMotivo('');
      mostrarAviso(titulo, mensaje);
      await cargar();
    } finally {
      setAnulando(false);
    }
  }

  function nuevaCompra() {
    iniciarBorrador();
    navigation.navigate('ComprasNueva');
  }

  if (!esAdmin) {
    return (
      <Pantalla>
        <Encabezado titulo="Historial de compras" onAtras={() => navigation.goBack()} />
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
        titulo="Historial de compras"
        subtitulo={
          compras.length === 0
            ? 'Consulta tus compras anteriores'
            : `${comprasFiltradas.length} ${
                comprasFiltradas.length === 1 ? 'compra' : 'compras'
              } · ${formatearDinero(totalFiltrado, simbolo)}`
        }
        onAtras={() => navigation.goBack()}
        derecha={
          <Pressable
            onPress={() => void cargar()}
            accessibilityRole="button"
            accessibilityLabel="Actualizar historial"
            style={({ pressed }) => [styles.botonIcono, { opacity: pressed ? 0.65 : 1 }]}
          >
            <MaterialIcons name="refresh" size={20} color="#FFFFFF" />
          </Pressable>
        }
      />
      <Superficie>
        {cargando && !settings ? (
          <EstadoCarga />
        ) : (
          <>
            {compras.length > 0 ? <FiltroFechaCompras control={filtroFecha} /> : null}
            <ScrollView
              style={{ flex: 1 }}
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
                      emoji="🧾"
                      titulo="Sin compras registradas"
                      subtitulo="Cuando registres una compra aparecerá aquí con su detalle."
                    />
                  </Tarjeta>
                  <Boton
                    titulo="Nueva compra"
                    icono="add-shopping-cart"
                    onPress={nuevaCompra}
                  />
                </>
              ) : comprasFiltradas.length === 0 ? (
                <Tarjeta>
                  <ListaVacia
                    emoji="🔎"
                    titulo="Sin compras en este período"
                    subtitulo="Prueba con otro filtro o selecciona Todas."
                  />
                </Tarjeta>
              ) : (
                comprasFiltradas.map((compra) => {
                const anulada = compra.deletedAt !== null;
                const etiquetaPago =
                  ETIQUETAS_FORMA_PAGO_COMPRA[compra.formaPago] ?? compra.formaPago;
                return (
                  <Tarjeta key={compra.uuid} estilo={anulada ? { opacity: 0.72 } : undefined}>
                    <View style={styles.compraCabecera}>
                      <View
                        style={[styles.compraIcono, { backgroundColor: colores.primarioSuave }]}
                      >
                        <MaterialIcons
                          name={
                            compra.formaPago === 'efectivo'
                              ? 'payments'
                              : compra.formaPago === 'mixto'
                                ? 'swap-horiz'
                                : 'credit-card'
                          }
                          size={20}
                          color={colores.primario}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={[styles.compraTotal, { color: colores.texto }]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                        >
                          {formatearDinero(compra.total, simbolo)}
                        </Text>
                        <Text
                          style={[styles.compraSub, { color: colores.textoSuave }]}
                          numberOfLines={1}
                        >
                          {formatoFechaHora(compra.fecha)} · {etiquetaPago}
                        </Text>
                      </View>
                      {anulada ? (
                        <Badge
                          texto="Anulada"
                          color={colores.peligroSuave}
                          colorTexto={colores.peligro}
                          icono="block"
                        />
                      ) : (
                        <Badge
                          texto={etiquetaPago}
                          color={colores.primarioSuave}
                          colorTexto={colores.primario}
                        />
                      )}
                    </View>

                    <View style={[styles.itemsCompra, { borderColor: colores.borde }]}>
                      {compra.items.map((item) => (
                        <View key={item.uuid} style={styles.itemCompraFila}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text
                              style={[styles.itemCompraNombre, { color: colores.texto }]}
                              numberOfLines={1}
                            >
                              {item.cantidad} × {item.nombre}
                            </Text>
                            <Text
                              style={[styles.itemCompraMeta, { color: colores.textoSuave }]}
                            >
                              {formatearDinero(item.costoUnitario, simbolo)} c/u
                            </Text>
                          </View>
                          <Text style={[styles.itemCompraMonto, { color: colores.texto }]}>
                            {formatearDinero(item.subtotal, simbolo)}
                          </Text>
                        </View>
                      ))}
                    </View>

                    {compra.formaPago === 'mixto' ? (
                      <View
                        style={[
                          styles.desgloseMixto,
                          {
                            backgroundColor: colores.superficieSuave,
                            borderColor: colores.borde,
                          },
                        ]}
                      >
                        <MaterialIcons name="swap-horiz" size={15} color={colores.primario} />
                        <Text
                          style={[styles.desgloseMixtoTexto, { color: colores.textoSuave }]}
                        >
                          {formatearDinero(compra.montoEfectivo, simbolo)} en efectivo +{' '}
                          {formatearDinero(compra.montoDigital, simbolo)} por transferencia
                        </Text>
                      </View>
                    ) : null}

                    {compra.proveedorNombre ? (
                      <View style={styles.proveedorFila}>
                        <MaterialIcons
                          name="local-shipping"
                          size={14}
                          color={colores.textoSuave}
                        />
                        <Text
                          style={[styles.proveedorTexto, { color: colores.textoSuave }]}
                          numberOfLines={1}
                        >
                          Proveedor: {compra.proveedorNombre}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.compraPie}>
                      <Text
                        style={[styles.compraMeta, { color: colores.textoSuave }]}
                        numberOfLines={1}
                      >
                        {compra.usuarioNombre
                          ? `Registró: ${compra.usuarioNombre}`
                          : 'Compra registrada'}
                      </Text>
                      {!anulada ? (
                        <Pressable
                          onPress={() => abrirAnulacion(compra)}
                          accessibilityRole="button"
                          accessibilityLabel={`Anular compra de ${formatearDinero(
                            compra.total,
                            simbolo
                          )}`}
                          style={({ pressed }) => [
                            styles.anularBoton,
                            {
                              backgroundColor: colores.peligroSuave,
                              opacity: pressed ? 0.7 : 1,
                            },
                          ]}
                        >
                          <MaterialIcons
                            name="delete-outline"
                            size={15}
                            color={colores.peligro}
                          />
                          <Text style={[styles.anularBotonTexto, { color: colores.peligro }]}>
                            Anular
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </Tarjeta>
                );
              })
              )}
            </ScrollView>
          </>
        )}
      </Superficie>

      <Hoja
        visible={anularHoja !== null && !confirmarAnulacion && !anulando}
        onCerrar={cerrarAnulacion}
        titulo="Anular compra"
        subtitulo="Se revertirán el stock y el saldo usado."
        pie={
          <Boton
            titulo="Anular compra"
            icono="delete-outline"
            variante="peligro"
            onPress={pedirConfirmacionAnulacion}
            cargando={anulando}
            bloqueado={motivo.trim().length > MAX_MOTIVO_COMPRA}
          />
        }
      >
        {anularHoja ? (
          <>
            <View
              style={[
                styles.anularResumen,
                { backgroundColor: colores.superficieSuave, borderColor: colores.borde },
              ]}
            >
              <Text style={[styles.anularEtiqueta, { color: colores.textoSuave }]}>
                Compra del {formatoFechaHora(anularHoja.fecha)}
              </Text>
              <Text style={[styles.anularTotal, { color: colores.texto }]}>
                {formatearDinero(anularHoja.total, simbolo)}
              </Text>
              <Text style={[styles.anularEtiqueta, { color: colores.textoSuave }]}>
                {anularHoja.items.length} producto(s) ·{' '}
                {ETIQUETAS_FORMA_PAGO_COMPRA[anularHoja.formaPago] ?? anularHoja.formaPago}
              </Text>
              {anularHoja.formaPago === 'mixto' ? (
                <Text style={[styles.anularEtiqueta, { color: colores.textoSuave }]}>
                  {formatearDinero(anularHoja.montoEfectivo, simbolo)} en efectivo +{' '}
                  {formatearDinero(anularHoja.montoDigital, simbolo)} por transferencia
                </Text>
              ) : null}
              {anularHoja.proveedorNombre ? (
                <Text style={[styles.anularEtiqueta, { color: colores.textoSuave }]}>
                  Proveedor: {anularHoja.proveedorNombre}
                </Text>
              ) : null}
            </View>

            <View style={[styles.alerta, { backgroundColor: colores.peligroSuave }]}>
              <MaterialIcons name="info-outline" size={17} color={colores.peligro} />
              <Text style={[styles.alertaTexto, { color: colores.peligro }]}>
                Se descontará del inventario la cantidad comprada y se devolverá el dinero{' '}
                {anularHoja.formaPago === 'efectivo'
                  ? 'a la caja'
                  : anularHoja.formaPago === 'digital'
                    ? 'al saldo digital'
                    : 'a la caja (la parte en efectivo) y al saldo digital (la parte transferida)'}.
                Si el stock ya no alcanza, no se podrá anular.
              </Text>
            </View>

            <Campo
              etiqueta="Motivo (opcional)"
              valor={motivo}
              onChange={(texto) => setMotivo(texto.slice(0, MAX_MOTIVO_COMPRA))}
              placeholder="Ej.: Compra duplicada o error de precio"
              icono="description"
              multiline
              maxLength={MAX_MOTIVO_COMPRA}
            />
            <Text
              style={[
                styles.ayuda,
                {
                  color:
                    motivo.trim().length > MAX_MOTIVO_COMPRA
                      ? colores.peligro
                      : colores.textoSuave,
                },
              ]}
            >
              {motivo.trim().length}/{MAX_MOTIVO_COMPRA} caracteres. La compra quedará en el
              historial como anulada.
            </Text>
          </>
        ) : null}
      </Hoja>

      <ConfirmarModal
        visible={confirmarAnulacion && anularHoja !== null}
        onCerrar={() => {
          if (!anulando) setConfirmarAnulacion(false);
        }}
        onConfirmar={() => void ejecutarAnulacion()}
        titulo="Anular compra"
        mensaje={
          anularHoja
            ? `¿Anular la compra de ${formatearDinero(
                anularHoja.total,
                simbolo
              )}? Se revertirán el stock y ${
                anularHoja.formaPago === 'mixto' ? 'los saldos usados' : 'el saldo usado'
              }.`
            : ''
        }
        textoConfirmar="Anular"
        peligro
      />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  botonIcono: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compraCabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  compraIcono: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compraTotal: {
    fontSize: typography.subtitulo,
    fontFamily: fuentes.display,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  compraSub: { fontSize: typography.micro, fontFamily: fuentes.regular, marginTop: 2 },
  compraMeta: { fontSize: typography.micro, fontFamily: fuentes.regular, flex: 1, minWidth: 0 },
  compraPie: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  anularBoton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: radius.full,
  },
  anularBotonTexto: { fontSize: 12, fontFamily: fuentes.semibold },

  itemsCompra: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
  },
  itemCompraFila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 6,
  },
  itemCompraNombre: { fontSize: typography.cuerpoChico, fontFamily: fuentes.medium },
  itemCompraMeta: { fontSize: 10, fontFamily: fuentes.regular, marginTop: 1 },
  itemCompraMonto: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    fontVariant: ['tabular-nums'],
  },
  desgloseMixto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    marginTop: spacing.sm,
  },
  desgloseMixtoTexto: {
    flex: 1,
    fontSize: 11,
    fontFamily: fuentes.medium,
    lineHeight: 15,
    fontVariant: ['tabular-nums'],
  },
  proveedorFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: spacing.sm,
  },
  proveedorTexto: {
    flex: 1,
    fontSize: 11,
    fontFamily: fuentes.medium,
  },

  anularResumen: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 2,
    marginBottom: spacing.sm,
  },
  anularEtiqueta: { fontSize: typography.micro, fontFamily: fuentes.regular },
  anularTotal: {
    fontSize: typography.tituloHoja,
    fontFamily: fuentes.display,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
    marginVertical: 2,
  },

  alerta: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  alertaTexto: {
    fontSize: typography.micro,
    fontFamily: fuentes.medium,
    flex: 1,
    lineHeight: 17,
  },
  ayuda: { fontSize: 11, fontFamily: fuentes.regular, lineHeight: 16 },
});

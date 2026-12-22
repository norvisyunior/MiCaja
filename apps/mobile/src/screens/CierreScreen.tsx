import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  calcularResumenCierre,
  guardarConteo,
  eliminarConteo,
  aplicarDiferenciasInventario,
  type ResumenCierre,
} from '../db/repos/cierre';
import {
  cerrarTurno,
  turnoAbierto,
  turnoAbiertoOCrear,
} from '../db/repos/turnos';
import { obtenerSettings } from '../db/repos/settings';
import { listarProductos } from '../db/repos/catalogo';
import { evaluarBloqueoOperativo } from '../licencias/verificar';
import type { TurnoCaja } from '../types';
import { useAvisos } from '../store/avisos';
import { useSesion } from '../store/sesion';
import { useSync } from '../store/sync';
import { useTema } from '../store/tema';
import {
  Boton,
  Campo,
  ConfirmarModal,
  Encabezado,
  EstadoCarga,
  Exito,
  Hoja,
  Pantalla,
  Sello,
  Superficie,
  Tarjeta,
  TarjetaAviso,
  parsearMonto,
  type NombreIcono,
} from '../components/UI';
import { fuentes, radius, spacing, typography } from '../theme';
import {
  formatearDinero,
  formatoFechaLarga,
  formatoHora,
} from '../utils/fechas';
import { NOMBRES_FORMA_PAGO } from '../utils/calculos';
import { pedirSyncAhora } from '../sync/disparador';
import type { ParamListRaiz, ParamListTabs } from '../navigation';

type Paso = 1 | 2 | 3 | 4;

const ETIQUETAS_PASO = ['Efectivo', 'Ventas', 'Inventario', 'Resumen'] as const;

/**
 * Convierte el texto de un campo numérico en un número válido. A diferencia de
 * `parsearMonto`, devuelve `null` cuando el texto no es un monto (por ejemplo
 * "abc"), para poder bloquear el avance en lugar de asumir 0.
 */
function numeroValido(texto: string): number | null {
  const limpio = texto.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(limpio)) return null;
  const n = Number(limpio);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export default function CierreScreen({
  esPestania = false,
}: {
  esPestania?: boolean;
}) {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz & ParamListTabs>>();
  const usuario = useSesion((s) => s.usuario);
  const pendientes = useSync((s) => s.pendientes);
  const mostrarAviso = useAvisos((s) => s.mostrar);

  const [turno, setTurno] = useState<TurnoCaja | null>(null);
  const [productos, setProductos] = useState<{ id: number; nombre: string; stock: number }[]>([]);
  const [resumen, setResumen] = useState<ResumenCierre | null>(null);
  const [simbolo, setSimbolo] = useState('$');
  const [cargando, setCargando] = useState(true);
  const [paso, setPaso] = useState<Paso>(1);
  const [completados, setCompletados] = useState<Record<Paso, boolean>>({
    1: false,
    2: false,
    3: false,
    4: false,
  });
  const [fondoTexto, setFondoTexto] = useState('');
  const [contadoTexto, setContadoTexto] = useState('');
  const [observacion, setObservacion] = useState('');
  const [resultado, setResultado] = useState<TurnoCaja | null>(null);
  const [listoParaVender, setListoParaVender] = useState(false);
  const [conteos, setConteos] = useState<Record<number, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [confirmarVisible, setConfirmarVisible] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [t, conf, prods] = await Promise.all([
        turnoAbierto(db, usuario?.id ?? 0),
        obtenerSettings(db),
        listarProductos(db),
      ]);
      const resumenActual = t ? await calcularResumenCierre(db, t.id) : null;
      setTurno(t);
      setProductos(prods.map((p) => ({ id: p.id, nombre: p.nombre, stock: p.stock })));
      setSimbolo(conf.simboloMoneda ?? '$');
      setResumen(resumenActual);
      setContadoTexto('');
      setConteos(
        resumenActual
          ? Object.fromEntries(
              resumenActual.conteos.map((c) => [c.productoId, String(c.cantidadContada)])
            )
          : {}
      );
      setPaso(1);
      setCompletados({ 1: false, 2: false, 3: false, 4: false });
      setObservacion('');
      setConfirmarVisible(false);
    } finally {
      setCargando(false);
    }
  }, [db, usuario?.id]);

  useFocusEffect(
    useCallback(() => {
      void cargar().catch(() => setCargando(false));
    }, [cargar])
  );

  async function abrirCaja() {
    const texto = fondoTexto.trim();
    if (texto === '') {
      mostrarAviso('Falta el efectivo inicial', 'Indica con cuánto dinero en efectivo abres el día.');
      return;
    }
    const fondo = parsearMonto(texto);
    if (fondo < 0) {
      mostrarAviso('Efectivo inválido', 'No puede ser negativo.');
      return;
    }
    const bloqueo = await evaluarBloqueoOperativo(db);
    if (bloqueo) {
      mostrarAviso(bloqueo.titulo, bloqueo.mensaje);
      return;
    }
    await turnoAbiertoOCrear(db, usuario?.id ?? 0, new Date(), fondo);
    setListoParaVender(true);
    await cargar();
    pedirSyncAhora();
  }

  const contado = numeroValido(contadoTexto);
  const diferencia =
    resumen && contado !== null ? contado - resumen.efectivoEsperado : null;
  const requiereObservacion = diferencia !== null && diferencia !== 0;
  const efectivoListo =
    contado !== null && (!requiereObservacion || observacion.trim().length > 0);
  const conteosValidos = Object.values(conteos).every(
    (texto) => texto.trim() === '' || numeroValido(texto) !== null
  );

  /**
   * Guarda en lote los conteos que el usuario escribió y elimina los que dejó
   * vacíos. Devuelve `false` si algún valor no es válido para no avanzar.
   */
  async function guardarConteosPendientes(): Promise<boolean> {
    if (!turno || !resumen) return false;
    try {
      for (const p of resumen.inventario) {
        const texto = conteos[p.productoId];
        if (texto === undefined) continue;
        const previo = resumen.conteos.find((c) => c.productoId === p.productoId);
        const limpio = texto.trim();

        if (limpio === '') {
          if (previo) await eliminarConteo(db, previo.id);
          continue;
        }

        const cantidad = numeroValido(limpio);
        if (cantidad === null) {
          mostrarAviso('Cantidad inválida', `Revisa el conteo de ${p.nombre}.`);
          return false;
        }
        if (previo && previo.cantidadContada === cantidad) continue;

        await guardarConteo(db, {
          turnoId: turno.id,
          productoId: p.productoId,
          cantidadSistema: p.final,
          cantidadContada: cantidad,
          usuarioId: usuario?.id ?? 0,
        });
      }
      setResumen(await calcularResumenCierre(db, turno.id));
      return true;
    } catch {
      mostrarAviso('Error', 'No se pudieron guardar los conteos de inventario.');
      return false;
    }
  }

  function continuarAVentas() {
    if (!efectivoListo) {
      mostrarAviso(
        'Falta completar el efectivo',
        contado === null
          ? 'Escribe cuánto efectivo contaste para continuar.'
          : 'Explica la diferencia antes de continuar.'
      );
      return;
    }
    setCompletados((c) => ({ ...c, 1: true }));
    setPaso(2);
  }

  function continuarAInventario() {
    setCompletados((c) => ({ ...c, 2: true }));
    setPaso(3);
  }

  function cambiarContado(texto: string) {
    setContadoTexto(texto);
    setCompletados((c) => (c[1] ? { ...c, 1: false } : c));
  }

  function cambiarObservacion(texto: string) {
    setObservacion(texto);
    setCompletados((c) => (c[1] ? { ...c, 1: false } : c));
  }

  function cambiarConteo(productoId: number, texto: string) {
    setConteos((c) => ({ ...c, [productoId]: texto }));
    setCompletados((c) => (c[3] ? { ...c, 3: false } : c));
  }

  async function continuarARevision() {
    if (guardando) return;
    if (!conteosValidos) {
      mostrarAviso('Conteo inválido', 'Revisa las cantidades marcadas en rojo.');
      return;
    }
    setGuardando(true);
    try {
      if (!(await guardarConteosPendientes())) return;
      setCompletados((c) => ({ ...c, 3: true }));
      setPaso(4);
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarCierre() {
    if (!turno || !resumen || guardando) return;
    if (contado === null) {
      mostrarAviso('Falta el efectivo contado', 'Escribe cuánto efectivo contaste.');
      return;
    }
    if (requiereObservacion && observacion.trim() === '') {
      mostrarAviso('Falta la observación', 'Explica la diferencia antes de cerrar.');
      return;
    }
    const bloqueo = await evaluarBloqueoOperativo(db);
    if (bloqueo) {
      mostrarAviso(bloqueo.titulo, bloqueo.mensaje);
      return;
    }
    setGuardando(true);
    try {
      // Las diferencias de inventario se aplican siempre; ya no dependen de un
      // interruptor manual. Los conteos quedaron guardados al confirmar el paso
      // de inventario.
      await aplicarDiferenciasInventario(db, turno.id, usuario?.id ?? 0);
      const cerrado = await cerrarTurno(
        db,
        turno.id,
        contado,
        new Date().toISOString(),
        {
          cantidadVentas: resumen.cantidadVentas,
          totalVendido: resumen.totalVendido,
          efectivoEsperado: resumen.efectivoEsperado,
          desglose: resumen.desglose,
        },
        usuario?.id ?? 0,
        observacion.trim() || null
      );
      setCompletados((c) => ({ ...c, 4: true }));
      setResultado(cerrado);
      setTurno(null);
      pedirSyncAhora();
      await cargar();
    } catch {
      mostrarAviso('Error', 'No se pudo confirmar el cierre.');
    } finally {
      setGuardando(false);
    }
  }

  if (cargando) {
    return (
      <Pantalla>
        <Encabezado titulo="Cierre del día" onAtras={() => navigation.goBack()} />
        <Superficie><EstadoCarga mensaje="Cargando caja…" /></Superficie>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado
        titulo="Cierre del día"
        subtitulo={turno ? 'Sigue los pasos para cerrar tu jornada' : 'Historial de cierres'}
        onAtras={esPestania ? undefined : () => navigation.goBack()}
      />
      <Superficie>
        <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
          {pendientes > 0 ? (
            <Tarjeta>
              <Text style={[styles.nota, { color: colores.textoSuave }]}>
                Hay {pendientes} operación(es) pendiente(s) de sincronizar. El cierre se guardará localmente y se subirá después.
              </Text>
            </Tarjeta>
          ) : null}

          {!turno ? (
            <>
              <Tarjeta>
                <Text style={[styles.titulo, { color: colores.texto }]}>Caja cerrada</Text>
                <Text style={[styles.nota, { color: colores.textoSuave }]}>
                  Indica el efectivo con el que abres la caja para comenzar la jornada.
                </Text>
                <Campo
                  etiqueta="Efectivo inicial"
                  valor={fondoTexto}
                  onChange={setFondoTexto}
                  teclado="numeric"
                  sufijo={simbolo}
                />
                <Text style={[styles.titulo, { color: colores.texto, marginTop: spacing.md }]}>
                  Inventario con el que abres el día
                </Text>
                {productos.length === 0 ? (
                  <Text style={[styles.nota, { color: colores.textoSuave }]}>No hay productos registrados.</Text>
                ) : (
                  productos.map((producto) => (
                    <View key={producto.id} style={styles.fila}>
                      <Text style={[styles.nota, { color: colores.texto, flex: 1 }]}>{producto.nombre}</Text>
                      <Text style={[styles.monto, { color: colores.texto }]}>{producto.stock} uds.</Text>
                    </View>
                  ))
                )}
                <Boton
                  titulo="Abrir caja"
                  icono="lock-open"
                  onPress={() => void abrirCaja()}
                  bloqueado={fondoTexto.trim() === ''}
                  estilo={{ marginTop: spacing.md }}
                />
              </Tarjeta>
            </>
          ) : resumen ? (
            <>
              <IndicadorPasos paso={paso} completados={completados} />

              {paso === 1 ? (
                <Tarjeta>
                  <CabeceraPaso
                    paso={1}
                    icono="payments"
                    titulo="Efectivo en caja"
                    descripcion="Registra el efectivo actual de tu caja antes de continuar."
                  />

                  <View style={styles.resumenBloque}>
                    <Fila etiqueta="Efectivo inicial" valor={formatearDinero(resumen.fondoInicial, simbolo)} />
                    <Fila etiqueta="Ventas cobradas en efectivo" valor={formatearDinero(resumen.ventasEfectivo, simbolo)} />
                    {resumen.pagos
                      .filter((p) => p.formaPago !== 'efectivo')
                      .map((p) => (
                        <Fila
                          key={p.formaPago}
                          etiqueta={`Ventas por ${NOMBRES_FORMA_PAGO[p.formaPago] ?? p.formaPago}`}
                          valor={formatearDinero(p.total, simbolo)}
                        />
                      ))}
                    <Fila
                      etiqueta="Total transferencias y otros métodos"
                      valor={formatearDinero(resumen.desglose.digital_total ?? 0, simbolo)}
                    />
                    <Fila etiqueta="Devoluciones en efectivo" valor={`− ${formatearDinero(resumen.devolucionesEfectivo, simbolo)}`} />
                    <Fila etiqueta="Compras pagadas en efectivo" valor={`− ${formatearDinero(resumen.comprasCaja, simbolo)}`} />
                    <Fila etiqueta="Efectivo esperado" valor={formatearDinero(resumen.efectivoEsperado, simbolo)} destacado />
                  </View>

                  <Text style={[styles.detalle, { color: colores.textoSuave, marginBottom: spacing.sm }]}>
                    Las transferencias y otros métodos no se cuentan como efectivo físico.
                  </Text>

                  <View
                    style={[
                      styles.requerido,
                      { backgroundColor: colores.primarioSuave, borderColor: colores.primario },
                    ]}
                  >
                    <View style={styles.requeridoCabecera}>
                      <MaterialIcons name="edit" size={15} color={colores.primario} />
                      <Text style={[styles.requeridoTexto, { color: colores.primario }]}>
                        CAMPO OBLIGATORIO
                      </Text>
                    </View>
                    <Campo
                      etiqueta="Efectivo contado"
                      valor={contadoTexto}
                      onChange={cambiarContado}
                      teclado="numeric"
                      sufijo={simbolo}
                      placeholder="0.00"
                      icono="payments"
                    />
                    <Text style={[styles.ayuda, { color: colores.textoSuave }]}>
                      Escribe el dinero que contaste físicamente para continuar.
                    </Text>
                    {contadoTexto.trim() !== '' && contado === null ? (
                      <Text style={[styles.ayuda, { color: colores.peligro }]}>
                        Escribe un monto válido (solo números).
                      </Text>
                    ) : null}
                  </View>

                  {diferencia !== null ? (
                    <TarjetaAviso
                      icono={diferencia === 0 ? 'check-circle' : 'warning'}
                      titulo={diferencia === 0 ? 'El dinero coincide' : diferencia > 0 ? 'Sobra dinero' : 'Falta dinero'}
                      destacado={`${diferencia > 0 ? '+' : ''}${formatearDinero(diferencia, simbolo)}`}
                      mensaje="No se modifica el esperado para ocultar la diferencia."
                      tono={diferencia === 0 ? 'exito' : 'advertencia'}
                    />
                  ) : null}

                  <Campo
                    etiqueta={requiereObservacion ? 'Observación *' : 'Observación (opcional)'}
                    valor={observacion}
                    onChange={cambiarObservacion}
                    placeholder="Explica la diferencia"
                    multiline
                  />
                  {requiereObservacion ? (
                    <Text style={[styles.ayuda, { color: colores.peligro }]}>
                      Obligatorio cuando el efectivo contado no coincide con el esperado.
                    </Text>
                  ) : null}

                  <Boton
                    titulo="Confirmar y continuar"
                    icono="arrow-forward"
                    onPress={continuarAVentas}
                    bloqueado={!efectivoListo}
                    estilo={{ marginTop: spacing.md }}
                  />
                </Tarjeta>
              ) : null}

              {paso === 2 ? (
                <Tarjeta>
                  <CabeceraPaso
                    paso={2}
                    icono="receipt-long"
                    titulo="Ventas"
                    descripcion="Revisa el total de ventas del día antes de continuar."
                  />

                  <View style={styles.resumenBloque}>
                    <Fila etiqueta="Total vendido" valor={formatearDinero(resumen.totalVendido, simbolo)} destacado />
                    <Fila etiqueta="Cantidad de ventas" valor={String(resumen.cantidadVentas)} />
                    <Fila etiqueta="Anulaciones / devoluciones" valor={String(resumen.anulaciones)} />
                    <Fila etiqueta="Reembolso en efectivo" valor={formatearDinero(resumen.devolucionesEfectivo, simbolo)} />
                    <Fila etiqueta="Reembolso digital" valor={formatearDinero(resumen.devolucionesDigital, simbolo)} />
                    {resumen.pagos.map((p) => (
                      <Fila
                        key={p.formaPago}
                        etiqueta={NOMBRES_FORMA_PAGO[p.formaPago] ?? p.formaPago}
                        valor={formatearDinero(p.total, simbolo)}
                      />
                    ))}
                  </View>

                  <View style={[styles.infoBanner, { backgroundColor: colores.exitoSuave }]}>
                    <MaterialIcons name="check-circle" size={18} color={colores.exito} />
                    <Text style={[styles.infoTexto, { color: colores.texto }]}>
                      Información de ventas registrada
                    </Text>
                  </View>

                  <Boton
                    titulo="Continuar"
                    icono="arrow-forward"
                    onPress={continuarAInventario}
                    estilo={{ marginTop: spacing.md }}
                  />
                  <Boton
                    titulo="Volver a efectivo"
                    icono="arrow-back"
                    variante="fantasma"
                    onPress={() => setPaso(1)}
                    estilo={{ marginTop: spacing.xs }}
                  />
                </Tarjeta>
              ) : null}

              {paso === 3 ? (
                <Tarjeta>
                  <CabeceraPaso
                    paso={3}
                    icono="inventory-2"
                    titulo="Inventario"
                    descripcion="Confirma el estado del inventario al finalizar el día."
                  />

                  <Text style={[styles.nota, { color: colores.textoSuave, marginBottom: spacing.sm }]}>
                    El conteo físico es opcional. Solo escribe la cantidad si quieres verificar un producto.
                  </Text>

                  {resumen.inventario.map((p) => {
                    const contadoProducto = conteos[p.productoId] ?? '';
                    const cantidad = numeroValido(contadoProducto);
                    const diferenciaInv =
                      cantidad === null ? null : cantidad - p.final;
                    const invalido =
                      contadoProducto.trim() !== '' && cantidad === null;
                    return (
                      <View
                        key={p.productoId}
                        style={[
                          styles.inventarioItem,
                          {
                            backgroundColor: colores.superficieSuave,
                            borderColor: invalido ? colores.peligro : colores.borde,
                          },
                        ]}
                      >
                        <View style={styles.inventarioCabecera}>
                          <Text
                            style={[styles.inventarioNombre, { color: colores.texto }]}
                            numberOfLines={1}
                          >
                            {p.nombre}
                          </Text>
                          {diferenciaInv !== null && diferenciaInv !== 0 ? (
                            <Sello
                              texto={`${diferenciaInv > 0 ? '+' : ''}${diferenciaInv}`}
                              color={diferenciaInv > 0 ? colores.exito : colores.peligro}
                            />
                          ) : null}
                        </View>
                        <Text style={[styles.detalle, { color: colores.textoSuave }]}>
                          Inicial {p.inicial} · +{p.entradas} · −{p.salidas} · final {p.final}
                        </Text>
                        <Campo
                          etiqueta="Contado"
                          valor={contadoProducto}
                          onChange={(t) => cambiarConteo(p.productoId, t)}
                          placeholder="Opcional"
                          teclado="numeric"
                          sufijo="uds"
                          estilo={{ marginTop: spacing.xs }}
                        />
                        {invalido ? (
                          <Text style={[styles.ayuda, { color: colores.peligro }]}>
                            Escribe una cantidad válida.
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}

                  <View
                    style={[
                      styles.infoBanner,
                      { backgroundColor: colores.primarioSuave, marginTop: spacing.md },
                    ]}
                  >
                    <MaterialIcons name="auto-fix-high" size={18} color={colores.primario} />
                    <Text style={[styles.infoTexto, { color: colores.texto }]}>
                      Las diferencias se aplican al inventario automáticamente al confirmar el cierre.
                    </Text>
                  </View>

                  <Boton
                    titulo="Confirmar y continuar"
                    icono="arrow-forward"
                    onPress={() => void continuarARevision()}
                    cargando={guardando}
                    bloqueado={!conteosValidos}
                    estilo={{ marginTop: spacing.md }}
                  />
                  <Boton
                    titulo="Volver a ventas"
                    icono="arrow-back"
                    variante="fantasma"
                    onPress={() => setPaso(2)}
                    estilo={{ marginTop: spacing.xs }}
                  />
                </Tarjeta>
              ) : null}

              {paso === 4 ? (
                <Tarjeta>
                  <CabeceraPaso
                    paso={4}
                    icono="assignment-turned-in"
                    titulo="Resumen del cierre"
                    descripcion="Verifica la información antes de finalizar."
                  />

                  <View
                    style={[
                      styles.resumenBloque,
                      styles.resumenTarjeta,
                      { backgroundColor: colores.superficieSuave, borderColor: colores.borde },
                    ]}
                  >
                    <Fila etiqueta="Efectivo actual" valor={formatearDinero(contado ?? 0, simbolo)} />
                    <Fila etiqueta="Total ventas" valor={formatearDinero(resumen.totalVendido, simbolo)} />
                    <Fila
                      etiqueta="Inventario"
                      valor={
                        resumen.conteos.length > 0
                          ? `${resumen.conteos.length} producto${resumen.conteos.length === 1 ? '' : 's'} verificado${resumen.conteos.length === 1 ? '' : 's'}`
                          : 'Sin conteos'
                      }
                    />
                  </View>

                  <View style={styles.resumenBloque}>
                    <Fila etiqueta="Efectivo esperado" valor={formatearDinero(resumen.efectivoEsperado, simbolo)} />
                    <Fila
                      etiqueta="Diferencia"
                      valor={`${(diferencia ?? 0) > 0 ? '+' : ''}${formatearDinero(diferencia ?? 0, simbolo)}`}
                      destacado
                    />
                    <Fila etiqueta="Cantidad de ventas" valor={String(resumen.cantidadVentas)} />
                    <Fila etiqueta="Cobrado en efectivo" valor={formatearDinero(resumen.ventasEfectivo, simbolo)} />
                    <Fila etiqueta="Compras pagadas en efectivo" valor={`− ${formatearDinero(resumen.comprasCaja, simbolo)}`} />
                    {resumen.pagos
                      .filter((p) => p.formaPago !== 'efectivo')
                      .map((p) => (
                        <Fila
                          key={p.formaPago}
                          etiqueta={NOMBRES_FORMA_PAGO[p.formaPago] ?? p.formaPago}
                          valor={formatearDinero(p.total, simbolo)}
                        />
                      ))}
                  </View>

                  <View
                    style={[
                      styles.infoBanner,
                      { backgroundColor: colores.advertenciaSuave },
                    ]}
                  >
                    <MaterialIcons name="info-outline" size={18} color={colores.advertencia} />
                    <Text style={[styles.infoTexto, { color: colores.texto }]}>
                      Una vez confirmado, no podrás modificar los datos de este día.
                    </Text>
                  </View>

                  <Boton
                    titulo="Finalizar cierre"
                    icono="lock"
                    cargando={guardando}
                    bloqueado={!efectivoListo || !conteosValidos}
                    onPress={() => setConfirmarVisible(true)}
                    estilo={{ marginTop: spacing.md }}
                  />
                  <Boton
                    titulo="Revisar efectivo"
                    icono="arrow-back"
                    variante="fantasma"
                    onPress={() => setPaso(1)}
                    estilo={{ marginTop: spacing.xs }}
                  />
                </Tarjeta>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </Superficie>

      <Hoja
        visible={listoParaVender}
        onCerrar={() => setListoParaVender(false)}
        titulo="Día listo para comenzar a vender"
        subtitulo="La caja está abierta con el efectivo inicial indicado."
      >
        <Exito
          titulo="Caja abierta"
          mensaje="Ya puedes registrar ventas. Al finalizar el día, vuelve aquí para hacer el cierre."
        />
        <Boton
          titulo="Nueva venta"
          icono="shopping-cart"
          onPress={() => {
            setListoParaVender(false);
            navigation.navigate('Vender');
          }}
          estilo={{ marginTop: spacing.md }}
        />
        <Boton
          titulo="Quedarse aquí"
          icono="check"
          variante="fantasma"
          onPress={() => setListoParaVender(false)}
          estilo={{ marginTop: spacing.xs }}
        />
      </Hoja>

      <Hoja
        visible={resultado !== null}
        onCerrar={() => setResultado(null)}
        titulo="Cierre realizado"
        alturaMaxima={0.92}
      >
        {resultado ? (
          <>
            <Exito
              titulo="¡Cierre realizado!"
              mensaje="Tu jornada ha sido cerrada correctamente."
            />

            <View
              style={[
                styles.exitoTarjeta,
                { backgroundColor: colores.superficieSuave, borderColor: colores.borde },
              ]}
            >
              <View style={styles.exitoFila}>
                <View style={[styles.exitoIcono, { backgroundColor: colores.superficie }]}>
                  <MaterialIcons name="calendar-today" size={16} color={colores.primario} />
                </View>
                <Text style={[styles.nota, { color: colores.textoSuave, flex: 1 }]}>Fecha</Text>
                <Text style={[styles.monto, { color: colores.texto }]}>
                  {formatoFechaLarga(resultado.cierre ?? new Date().toISOString())}
                </Text>
              </View>
              <View style={[styles.exitoDivisor, { backgroundColor: colores.borde }]} />
              <View style={styles.exitoFila}>
                <View style={[styles.exitoIcono, { backgroundColor: colores.superficie }]}>
                  <MaterialIcons name="schedule" size={16} color={colores.primario} />
                </View>
                <Text style={[styles.nota, { color: colores.textoSuave, flex: 1 }]}>Hora</Text>
                <Text style={[styles.monto, { color: colores.texto }]}>
                  {formatoHora(resultado.cierre ?? new Date().toISOString())}
                </Text>
              </View>
            </View>

            <View style={styles.resumenBloque}>
              <Fila etiqueta="Efectivo esperado" valor={formatearDinero(resultado.efectivoEsperado, simbolo)} />
              <Fila etiqueta="Efectivo contado" valor={formatearDinero(resultado.dineroReal ?? 0, simbolo)} />
              <Fila
                etiqueta="Diferencia"
                valor={`${(resultado.diferencia ?? 0) > 0 ? '+' : ''}${formatearDinero(resultado.diferencia ?? 0, simbolo)}`}
                destacado
              />
            </View>

            <Boton
              titulo="Volver al inicio"
              icono="home"
              onPress={() => {
                setResultado(null);
                navigation.navigate('Inicio');
              }}
              estilo={{ marginTop: spacing.md }}
            />
          </>
        ) : null}
      </Hoja>

      <ConfirmarModal
        visible={confirmarVisible}
        onCerrar={() => setConfirmarVisible(false)}
        onConfirmar={() => void confirmarCierre()}
        titulo="¿Confirmar cierre?"
        mensaje="Una vez realizado, no podrás modificar los datos de este día."
        textoConfirmar="Confirmar"
      />

    </Pantalla>
  );
}

function IndicadorPasos({
  paso,
  completados,
}: {
  paso: Paso;
  completados: Record<Paso, boolean>;
}) {
  const { colores } = useTema();
  return (
    <View
      style={[
        styles.pasos,
        { backgroundColor: colores.superficie, borderColor: colores.borde },
      ]}
    >
      {([1, 2, 3, 4] as Paso[]).map((p, indice) => {
        const activo = paso === p;
        const hecho = completados[p];
        return (
          <View key={p} style={styles.paso}>
            <View style={styles.pasoLineaFila}>
              <View
                style={[
                  styles.pasoLinea,
                  {
                    backgroundColor:
                      p > 1 && completados[(p - 1) as Paso]
                        ? colores.primario
                        : colores.borde,
                  },
                  p === 1 && { opacity: 0 },
                ]}
              />
              <View
                style={[
                  styles.pasoCirculo,
                  {
                    backgroundColor: hecho
                      ? colores.primario
                      : activo
                        ? colores.primarioSuave
                        : colores.superficieSuave,
                    borderColor:
                      hecho || activo ? colores.primario : colores.borde,
                  },
                ]}
              >
                {hecho ? (
                  <MaterialIcons name="check" size={15} color="#FFFFFF" />
                ) : (
                  <Text
                    style={[
                      styles.pasoNumero,
                      { color: activo ? colores.primario : colores.textoSuave },
                    ]}
                  >
                    {p}
                  </Text>
                )}
              </View>
              <View
                style={[
                  styles.pasoLinea,
                  {
                    backgroundColor: completados[p]
                      ? colores.primario
                      : colores.borde,
                  },
                  p === 4 && { opacity: 0 },
                ]}
              />
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.pasoEtiqueta,
                {
                  color: activo
                    ? colores.primario
                    : hecho
                      ? colores.texto
                      : colores.textoSuave,
                },
              ]}
            >
              {ETIQUETAS_PASO[indice]}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function CabeceraPaso({
  paso,
  icono,
  titulo,
  descripcion,
}: {
  paso: Paso;
  icono: NombreIcono;
  titulo: string;
  descripcion: string;
}) {
  const { colores } = useTema();
  return (
    <View style={styles.pasoCabecera}>
      <View style={[styles.pasoIcono, { backgroundColor: colores.primarioSuave }]}>
        <MaterialIcons name={icono} size={32} color={colores.primario} />
      </View>
      <Text style={[styles.pasoEyebrow, { color: colores.primario }]}>
        PASO {paso} DE 4
      </Text>
      <Text style={[styles.pasoTitulo, { color: colores.texto }]}>{titulo}</Text>
      <Text style={[styles.pasoDescripcion, { color: colores.textoSuave }]}>
        {descripcion}
      </Text>
    </View>
  );
}

function Fila({
  etiqueta,
  valor,
  destacado,
}: {
  etiqueta: string;
  valor: string;
  destacado?: boolean;
}) {
  const { colores } = useTema();
  return (
    <View
      style={[
        styles.fila,
        destacado && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colores.borde, marginTop: spacing.xs, paddingTop: spacing.sm },
      ]}
    >
      <Text style={[styles.nota, { color: colores.textoSuave }]}>{etiqueta}</Text>
      <Text style={[styles.monto, { color: colores.texto, fontFamily: destacado ? fuentes.bold : fuentes.semibold }]}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl },
  titulo: { fontSize: typography.destacado, fontFamily: fuentes.display },
  nota: { fontSize: typography.cuerpoChico, fontFamily: fuentes.regular },
  detalle: { fontSize: typography.micro, fontFamily: fuentes.regular, marginTop: 2 },
  ayuda: { fontSize: typography.micro, fontFamily: fuentes.regular, lineHeight: 16, marginTop: 6 },
  fila: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 6 },
  monto: { fontSize: typography.cuerpoChico, fontFamily: fuentes.semibold, fontVariant: ['tabular-nums'] },
  resumenBloque: { marginTop: spacing.sm, marginBottom: spacing.xs },
  resumenTarjeta: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  exitoTarjeta: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginTop: spacing.sm,
  },
  exitoFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  exitoIcono: {
    width: 30,
    height: 30,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exitoDivisor: { height: StyleSheet.hairlineWidth },

  pasos: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.xl,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  paso: { flex: 1, alignItems: 'center' },
  pasoLineaFila: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  pasoLinea: { flex: 1, height: 2 },
  pasoCirculo: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasoNumero: { fontSize: 12, fontFamily: fuentes.bold },
  pasoEtiqueta: {
    fontSize: 10,
    fontFamily: fuentes.semibold,
    marginTop: 6,
    textAlign: 'center',
  },

  pasoCabecera: { alignItems: 'center', gap: 3, marginBottom: spacing.md },
  pasoIcono: {
    width: 68,
    height: 68,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  pasoEyebrow: { fontSize: 10, fontFamily: fuentes.bold, letterSpacing: 1 },
  pasoTitulo: {
    fontSize: typography.tituloHoja,
    fontFamily: fuentes.display,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  pasoDescripcion: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.regular,
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: spacing.sm,
  },

  requerido: {
    borderWidth: 1.5,
    borderRadius: radius.tarjeta,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  requeridoCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.sm,
  },
  requeridoTexto: { fontSize: 10, fontFamily: fuentes.bold, letterSpacing: 0.6 },

  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
  },
  infoTexto: {
    flex: 1,
    fontSize: typography.micro,
    fontFamily: fuentes.medium,
    lineHeight: 16,
  },

  inventarioItem: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    marginTop: spacing.sm,
  },
  inventarioCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  inventarioNombre: {
    flex: 1,
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
  },
});

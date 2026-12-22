import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  actualizarMovimientoCapital,
  anularMovimientoCapital,
  calcularEfectivoLocal,
  obtenerMovimientoCapital,
  registrarMovimientoCapital,
  type MovimientoCapital,
} from '../db/repos/capital';
import { obtenerSettings } from '../db/repos/settings';
import { turnoAbierto } from '../db/repos/turnos';
import { nuevoUuid } from '../db/contexto';
import { type Settings } from '../types';
import { useAvisos } from '../store/avisos';
import { useSesion } from '../store/sesion';
import { useTema } from '../store/tema';
import {
  Boton,
  Campo,
  ConfirmarModal,
  Encabezado,
  EstadoCarga,
  Pantalla,
  Superficie,
  Tarjeta,
  parsearMonto,
  type NombreIcono,
} from '../components/UI';
import { fuentes, radius, spacing, typography, type PaletaColores } from '../theme';
import { formatearDinero, formatoFechaHora } from '../utils/fechas';
import type { ParamListRaiz, ParamListTabs } from '../navigation';

type TipoCapitalUI = 'entrada' | 'retiro' | 'otra_salida';

export default function MovimientoCapitalScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz & ParamListTabs>>();
  const route = useRoute<RouteProp<ParamListRaiz, 'MovimientoCapital'>>();
  const usuario = useSesion((s) => s.usuario);
  const mostrarAviso = useAvisos((s) => s.mostrar);

  const movimientoId = route.params?.movimientoId;
  const esEdicion = typeof movimientoId === 'number';

  const [tipo, setTipo] = useState<TipoCapitalUI>('entrada');
  const [monto, setMonto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [fecha, setFecha] = useState(() => new Date().toISOString());
  const [saldo, setSaldo] = useState(0);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [original, setOriginal] = useState<MovimientoCapital | null>(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [confirmarAnulacion, setConfirmarAnulacion] = useState(false);

  // Identificador idempotente: se mantiene durante toda la vida del formulario
  // para que dos pulsaciones o un reintento no creen movimientos duplicados.
  const uuidRef = useMemo(() => nuevoUuid(), []);

  useEffect(() => {
    let activo = true;
    (async () => {
      setCargando(true);
      try {
        const [conf, saldoActual] = await Promise.all([
          obtenerSettings(db),
          calcularEfectivoLocal(db),
        ]);
        if (!activo) return;
        setSettings(conf);
        setSaldo(saldoActual);

        if (typeof movimientoId === 'number') {
          const mov = await obtenerMovimientoCapital(db, movimientoId);
          if (!activo) return;
          if (!mov || mov.tipo === 'gasto' || mov.tipo === 'compra') {
            mostrarAviso('Movimiento no disponible', 'No se pudo abrir este movimiento.');
            navigation.goBack();
            return;
          }
          setOriginal(mov);
          setTipo(mov.tipo);
          setMonto(String(mov.monto));
          setDescripcion(mov.descripcion);
          setFecha(mov.createdAt);
        }
      } catch {
        if (activo) mostrarAviso('Error', 'No se pudo cargar el movimiento.');
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, [db, movimientoId, navigation, mostrarAviso]);

  const simbolo = settings?.simboloMoneda ?? '$';
  const esAdmin = usuario?.rol === 'admin';

  // Saldo disponible real para validar una salida. Si estamos editando, el
  // saldo actual ya incluye el efecto del movimiento original, por lo que se
  // neutraliza antes de comparar.
  const disponible = useMemo(() => {
    const efectoOriginal = original
      ? original.tipo === 'entrada'
        ? original.monto
        : -original.monto
      : 0;
    return Math.round((saldo - efectoOriginal) * 100) / 100;
  }, [saldo, original]);

  async function guardar() {
    if (guardando) return;
    const valor = parsearMonto(monto);
    if (!(valor > 0)) {
      mostrarAviso('Monto inválido', 'El monto debe ser mayor que cero.');
      return;
    }
    if (tipo !== 'entrada' && valor > disponible + 0.0001) {
      mostrarAviso(
        'Saldo insuficiente',
        `El efectivo disponible en caja es ${formatearDinero(Math.max(0, disponible), simbolo)}.`
      );
      return;
    }

    setGuardando(true);
    try {
      if (esEdicion && typeof movimientoId === 'number') {
        await actualizarMovimientoCapital(db, movimientoId, {
          tipo,
          monto: valor,
          descripcion,
        });
      } else {
        const turno = await turnoAbierto(db, usuario?.id ?? 0);
        await registrarMovimientoCapital(db, {
          tipo,
          monto: valor,
          descripcion,
          usuarioId: usuario?.id ?? null,
          turnoId: turno?.id ?? null,
          uuid: uuidRef,
        });
      }
      navigation.goBack();
    } catch (e) {
      setGuardando(false);
      const codigo = e instanceof Error ? e.message : '';
      if (codigo === 'SALDO_INSUFICIENTE') {
        mostrarAviso(
          'Saldo insuficiente',
          'No hay efectivo suficiente en caja para esta salida.'
        );
      } else {
        mostrarAviso('Error', 'No se pudo guardar el movimiento.');
      }
    }
  }

  async function anular() {
    if (typeof movimientoId !== 'number') return;
    try {
      await anularMovimientoCapital(db, movimientoId);
      setConfirmarAnulacion(false);
      navigation.goBack();
    } catch {
      setConfirmarAnulacion(false);
      mostrarAviso('Error', 'No se pudo anular el movimiento.');
    }
  }

  if (!esAdmin) {
    return (
      <Pantalla>
        <Encabezado titulo="Agregar movimiento" onAtras={() => navigation.goBack()} />
        <Superficie>
          <Tarjeta>
            <Text style={[styles.sinDatos, { color: colores.textoSuave }]}>
              Esta acción solo está disponible para administradores.
            </Text>
          </Tarjeta>
        </Superficie>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado
        titulo={esEdicion ? 'Editar movimiento' : 'Agregar movimiento'}
        subtitulo={
          esEdicion ? 'Actualiza el registro sin perder el historial' : 'Inyección o extracción de efectivo'
        }
        onAtras={() => navigation.goBack()}
      />
      <Superficie>
        {cargando ? (
          <EstadoCarga />
        ) : (
          <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
            <Text style={[styles.etiqueta, { color: colores.textoSuave }]}>Tipo de movimiento</Text>
            <View style={styles.opcionesFila}>
              <OpcionTipo
                activo={tipo === 'entrada'}
                icono="arrow-downward"
                color={colores.exito}
                titulo="Inyección de efectivo"
                sub="Agregar dinero a la caja"
                colores={colores}
                onPress={() => setTipo('entrada')}
              />
              <OpcionTipo
                activo={tipo === 'retiro'}
                icono="arrow-upward"
                color={colores.info}
                titulo="Extracción de efectivo"
                sub="Retirar dinero de la caja"
                colores={colores}
                onPress={() => setTipo('retiro')}
              />
            </View>

            <Campo
              etiqueta="Monto"
              valor={monto}
              onChange={setMonto}
              teclado="numeric"
              sufijo={simbolo}
              placeholder="0.00"
              icono="payments"
            />
            {tipo !== 'entrada' ? (
              <Text style={[styles.disponible, { color: colores.textoSuave }]}>
                Efectivo disponible en caja: {formatearDinero(Math.max(0, disponible), simbolo)}
              </Text>
            ) : null}

            <Campo
              etiqueta="Descripción (opcional)"
              valor={descripcion}
              onChange={setDescripcion}
              placeholder="Ej.: Capital inicial, reposición de caja"
              icono="description"
              maxLength={140}
            />

            <Campo
              etiqueta="Fecha y hora"
              valor={formatoFechaHora(fecha)}
              onChange={() => undefined}
              icono="schedule"
              editable={false}
            />
            <Text style={[styles.nota, { color: colores.textoSuave }]}>
              La fecha y la hora se registran automáticamente al guardar el movimiento.
            </Text>

            <Boton
              titulo="Guardar movimiento"
              icono="save"
              tamanio="lg"
              onPress={() => void guardar()}
              cargando={guardando}
              estilo={{ marginTop: spacing.sm }}
            />

            {esEdicion ? (
              <Boton
                titulo="Anular movimiento"
                icono="delete-outline"
                variante="peligro"
                tamanio="sm"
                onPress={() => setConfirmarAnulacion(true)}
              />
            ) : null}
          </ScrollView>
        )}
      </Superficie>

      <ConfirmarModal
        visible={confirmarAnulacion}
        onCerrar={() => setConfirmarAnulacion(false)}
        onConfirmar={() => void anular()}
        titulo="Anular movimiento"
        mensaje="El movimiento se conservará en el historial como anulado. No se elimina información histórica."
        textoConfirmar="Anular"
        peligro
      />
    </Pantalla>
  );
}

function OpcionTipo({
  activo,
  icono,
  color,
  titulo,
  sub,
  colores,
  onPress,
}: {
  activo: boolean;
  icono: NombreIcono;
  color: string;
  titulo: string;
  sub: string;
  colores: PaletaColores;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.opcion,
        {
          borderWidth: activo ? 2 : 1,
          borderColor: activo ? colores.primario : colores.borde,
          backgroundColor: activo ? colores.primarioSuave : colores.superficie,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      {activo ? (
        <View style={[styles.opcionCheck, { backgroundColor: colores.primario }]}>
          <MaterialIcons name="check" size={14} color="#FFFFFF" />
        </View>
      ) : null}
      <View style={[styles.opcionIcono, { backgroundColor: color }]}>
        <MaterialIcons name={icono} size={26} color="#FFFFFF" />
      </View>
      <Text style={[styles.opcionTitulo, { color: colores.texto }]}>{titulo}</Text>
      <Text style={[styles.opcionSub, { color: colores.textoSuave }]}>{sub}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl },
  etiqueta: { fontSize: typography.cuerpoChico, fontFamily: fuentes.medium, marginBottom: -spacing.xs },
  opcionesFila: { flexDirection: 'row', gap: spacing.md },
  opcion: {
    flex: 1,
    borderRadius: radius.xl,
    padding: spacing.md,
    paddingTop: spacing.lg,
    minHeight: 176,
    alignItems: 'center',
    gap: 4,
  },
  opcionCheck: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 24,
    height: 24,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  opcionIcono: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  opcionTitulo: {
    fontSize: typography.destacado,
    fontFamily: fuentes.display,
    letterSpacing: -0.3,
    lineHeight: 21,
    textAlign: 'center',
  },
  opcionSub: {
    fontSize: typography.micro,
    fontFamily: fuentes.regular,
    lineHeight: 15,
    textAlign: 'center',
  },

  disponible: { fontSize: typography.micro, fontFamily: fuentes.medium, marginTop: -spacing.xs, marginLeft: 4 },
  nota: { fontSize: 11, fontFamily: fuentes.regular, lineHeight: 16, marginTop: -spacing.xs },
  sinDatos: { fontSize: typography.cuerpo, fontFamily: fuentes.regular, textAlign: 'center', paddingVertical: spacing.md },
});

import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import { listarTurnos } from '../db/repos/turnos';
import { listarUsuarios } from '../db/repos/catalogo';
import { obtenerSettings } from '../db/repos/settings';
import type { TurnoCaja } from '../types';
import { useSesion } from '../store/sesion';
import { useTema } from '../store/tema';
import {
  Encabezado,
  Hoja,
  Pantalla,
  Superficie,
  Tarjeta,
} from '../components/UI';
import { fuentes, spacing, typography } from '../theme';
import { formatearDinero, formatoFechaHora } from '../utils/fechas';
import type { ParamListRaiz, ParamListTabs } from '../navigation';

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
    <View style={[styles.fila, destacado && { borderTopWidth: 1, borderTopColor: colores.borde, marginTop: spacing.xs, paddingTop: spacing.sm }]}>
      <Text style={[styles.etiqueta, { color: colores.textoSuave }]}>{etiqueta}</Text>
      <Text style={[styles.valor, { color: colores.texto, fontFamily: destacado ? fuentes.bold : fuentes.semibold }]}>
        {valor}
      </Text>
    </View>
  );
}

export default function HistorialCierresScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz & ParamListTabs>>();
  const usuario = useSesion((s) => s.usuario);
  const [cierres, setCierres] = useState<TurnoCaja[]>([]);
  const [nombresUsuarios, setNombresUsuarios] = useState<Record<number, string>>({});
  const [simbolo, setSimbolo] = useState('$');
  const [detalle, setDetalle] = useState<TurnoCaja | null>(null);

  const cargar = useCallback(async () => {
    const [lista, conf, usuarios] = await Promise.all([
      listarTurnos(db, 500),
      obtenerSettings(db),
      listarUsuarios(db),
    ]);
    const limite = Date.now() - 30 * 86_400_000;
    setCierres(
      lista.filter((t) => {
        if (t.estado !== 'cerrado') return false;
        const fecha = new Date(t.cierre ?? t.apertura).getTime();
        return Number.isFinite(fecha) && fecha >= limite;
      })
    );
    setNombresUsuarios(
      Object.fromEntries(usuarios.map((u) => [u.id, u.nombre]))
    );
    setSimbolo(conf.simboloMoneda ?? '$');
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar])
  );

  function nombreUsuario(id: number | null): string {
    return id == null ? '—' : (nombresUsuarios[id] ?? '—');
  }

  if (usuario?.rol !== 'admin') {
    return (
      <Pantalla>
        <Encabezado titulo="Historial de cierres" onAtras={() => navigation.goBack()} />
        <Superficie>
          <Tarjeta>
            <Text style={[styles.sinDatos, { color: colores.textoSuave }]}>
              Esta información solo está disponible para los administradores.
            </Text>
          </Tarjeta>
        </Superficie>
      </Pantalla>
    );
  }

  return (
    <Pantalla>
      <Encabezado
        titulo="Historial de cierres"
        onAtras={() => navigation.goBack()}
      />
      <Superficie>
        {cierres.length === 0 ? (
          <Tarjeta>
            <Text style={[styles.sinDatos, { color: colores.textoSuave }]}>
              Todavía no hay cierres registrados.
            </Text>
          </Tarjeta>
        ) : (
          <FlatList
            data={cierres}
            keyExtractor={(item) => item.uuid ?? String(item.id)}
            contentContainerStyle={styles.lista}
            renderItem={({ item }) => (
              <Tarjeta onPress={() => setDetalle(item)}>
                <Text style={[styles.fecha, { color: colores.texto }]}>
                  {formatoFechaHora(item.cierre ?? item.apertura)}
                </Text>
                <Fila etiqueta="Efectivo inicial" valor={formatearDinero(item.fondoInicial, simbolo)} />
                <Fila etiqueta="Abierto por" valor={nombreUsuario(item.usuarioId)} />
                <Fila
                  etiqueta="Cerrado por"
                  valor={nombreUsuario(item.cerradoPorUsuarioId ?? item.usuarioId)}
                />
                <Fila etiqueta="Total vendido" valor={formatearDinero(item.totalEsperado, simbolo)} />
                <Fila
                  etiqueta="Transferencias y otros métodos"
                  valor={formatearDinero(item.desglose?.digital_total ?? 0, simbolo)}
                />
                <Fila etiqueta="Efectivo contado" valor={formatearDinero(item.dineroReal ?? 0, simbolo)} />
                <Fila
                  etiqueta="Diferencia"
                  valor={formatearDinero(item.diferencia ?? 0, simbolo)}
                  destacado
                />
              </Tarjeta>
            )}
          />
        )}
      </Superficie>

      <Hoja visible={detalle !== null} onCerrar={() => setDetalle(null)} titulo="Detalle del cierre">
        {detalle ? (
          <>
            <Fila etiqueta="Fecha" valor={formatoFechaHora(detalle.cierre ?? detalle.apertura)} />
            <Fila etiqueta="Efectivo inicial" valor={formatearDinero(detalle.fondoInicial, simbolo)} />
            <Fila etiqueta="Abierto por" valor={nombreUsuario(detalle.usuarioId)} />
            <Fila
              etiqueta="Cerrado por"
              valor={nombreUsuario(detalle.cerradoPorUsuarioId ?? detalle.usuarioId)}
            />
            <Fila etiqueta="Ventas" valor={`${detalle.ventasCount} · ${formatearDinero(detalle.totalEsperado, simbolo)}`} />
            <Fila
              etiqueta="Ventas cobradas en efectivo"
              valor={formatearDinero(
                detalle.desglose?.ventas_efectivo ??
                  Math.max(
                    0,
                    detalle.totalEsperado - (detalle.desglose?.digital_total ?? 0)
                  ),
                simbolo
              )}
            />
            <Fila
              etiqueta="Transferencias y otros métodos"
              valor={formatearDinero(detalle.desglose?.digital_total ?? 0, simbolo)}
            />
            <Fila etiqueta="Efectivo esperado" valor={formatearDinero(detalle.efectivoEsperado, simbolo)} />
            <Fila etiqueta="Efectivo contado" valor={formatearDinero(detalle.dineroReal ?? 0, simbolo)} />
            <Fila etiqueta="Diferencia" valor={formatearDinero(detalle.diferencia ?? 0, simbolo)} destacado />
            {detalle.observacionDiferencia ? (
              <Text style={[styles.observacion, { color: colores.textoSuave }]}>
                {detalle.observacionDiferencia}
              </Text>
            ) : null}
          </>
        ) : null}
      </Hoja>
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  lista: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl },
  fecha: { fontSize: typography.destacado, fontFamily: fuentes.display, marginBottom: spacing.sm },
  fila: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 5 },
  etiqueta: { fontSize: typography.cuerpoChico, fontFamily: fuentes.regular },
  valor: { fontSize: typography.cuerpoChico, fontVariant: ['tabular-nums'] },
  observacion: { fontSize: typography.cuerpoChico, fontFamily: fuentes.regular, marginTop: spacing.md },
  sinDatos: { fontSize: typography.cuerpo, fontFamily: fuentes.regular, textAlign: 'center', paddingVertical: spacing.lg },
});

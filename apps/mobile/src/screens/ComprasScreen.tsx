import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { calcularDigitalLocal, calcularEfectivoLocal } from '../db/repos/capital';
import { obtenerSettings } from '../db/repos/settings';
import type { Settings } from '../types';
import { useAvisos } from '../store/avisos';
import { useCompraBorrador } from '../store/compraBorrador';
import { useSesion } from '../store/sesion';
import { useTema } from '../store/tema';
import {
  Encabezado,
  EstadoCarga,
  Pantalla,
  Superficie,
  Tarjeta,
} from '../components/UI';
import {
  AccionCompras,
  estilosCompras,
  TarjetaNuevaCompra,
  TarjetaSaldo,
} from '../components/ComprasUI';
import { fuentes, radius, spacing, typography } from '../theme';
import type { ParamListRaiz } from '../navigation';

export default function ComprasScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz>>();
  const usuario = useSesion((s) => s.usuario);
  const mostrarAviso = useAvisos((s) => s.mostrar);
  const iniciarBorrador = useCompraBorrador((s) => s.iniciar);

  const [settings, setSettings] = useState<Settings | null>(null);
  const [efectivo, setEfectivo] = useState(0);
  const [digital, setDigital] = useState(0);
  const [cargando, setCargando] = useState(true);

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
      duration: 320,
      useNativeDriver: true,
    }).start();
  }, [aparicion, cargando]);

  const esAdmin = usuario?.rol === 'admin';
  const simbolo = settings?.simboloMoneda ?? '$';

  function abrirNuevaCompra() {
    iniciarBorrador();
    navigation.navigate('ComprasNueva');
  }

  if (!esAdmin) {
    return (
      <Pantalla>
        <Encabezado
          titulo="Compras"
          subtitulo="Gestiona tus compras y reposición de inventario"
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
        titulo="Compras"
        subtitulo="Gestiona tus compras y reposición de inventario"
        onAtras={() => navigation.goBack()}
        derecha={
          <Pressable
            onPress={() => void cargar()}
            accessibilityRole="button"
            accessibilityLabel="Actualizar saldos"
            style={({ pressed }) => [
              styles.botonIcono,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <MaterialIcons name="refresh" size={20} color="#FFFFFF" />
          </Pressable>
        }
      />
      <Superficie>
        {cargando && !settings ? (
          <EstadoCarga />
        ) : (
          <Animated.View
            style={{
              flex: 1,
              opacity: aparicion,
              transform: [
                {
                  translateY: aparicion.interpolate({
                    inputRange: [0, 1],
                    outputRange: [12, 0],
                  }),
                },
              ],
            }}
          >
            <ScrollView
              contentContainerStyle={estilosCompras.contenido}
              showsVerticalScrollIndicator={false}
            >
              <TarjetaNuevaCompra onPress={abrirNuevaCompra} />

              <View style={{ gap: spacing.sm }}>
                <Text style={[styles.seccionMini, { color: colores.textoSuave }]}>
                  Saldo disponible
                </Text>
                <View style={estilosCompras.fila}>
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
              </View>

              <View style={{ gap: spacing.sm }}>
                <Text
                  style={[
                    styles.seccionMini,
                    { color: colores.textoSuave, marginTop: spacing.xs },
                  ]}
                >
                  Acciones
                </Text>
                <AccionCompras
                  icono="history"
                  titulo="Historial de compras"
                  descripcion="Consulta tus compras anteriores."
                  onPress={() => navigation.navigate('ComprasHistorial')}
                />
                <AccionCompras
                  icono="local-shipping"
                  titulo="Proveedores"
                  descripcion="Gestiona tus proveedores."
                  colorIcono={colores.info}
                  colorFondo={colores.infoSuave}
                  onPress={() => navigation.navigate('ComprasProveedores')}
                />
                <AccionCompras
                  icono="bar-chart"
                  titulo="Reportes"
                  descripcion="Consulta información de tus compras."
                  colorIcono={colores.exito}
                  colorFondo={colores.exitoSuave}
                  onPress={() => navigation.navigate('ComprasReportes')}
                />
              </View>
            </ScrollView>
          </Animated.View>
        )}
      </Superficie>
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
  seccionMini: {
    fontSize: typography.micro,
    fontFamily: fuentes.semibold,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
});

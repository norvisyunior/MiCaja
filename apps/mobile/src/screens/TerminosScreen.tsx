import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Boton, Encabezado, Pantalla, Superficie, Tarjeta } from '../components/UI';
import { guardarSettingLocal } from '../db/repos/settings';
import { APP_VERSION } from '../sync/activacion';
import { useTema } from '../store/tema';
import { fuentes, spacing, typography } from '../theme';

function Seccion({
  icono,
  titulo,
  children,
}: {
  icono: ComponentProps<typeof MaterialIcons>['name'];
  titulo: string;
  children: ReactNode;
}) {
  const { colores } = useTema();
  return (
    <Tarjeta estilo={styles.seccion}>
      <View style={styles.seccionCabecera}>
        <View style={[styles.seccionIcono, { backgroundColor: colores.primarioSuave }]}>
          <MaterialIcons name={icono} size={19} color={colores.primario} />
        </View>
        <Text style={[styles.seccionTitulo, { color: colores.texto }]}>{titulo}</Text>
      </View>
      {children}
    </Tarjeta>
  );
}

function Punto({ children }: { children: ReactNode }) {
  const { colores } = useTema();
  return (
    <View style={styles.punto}>
      <MaterialIcons name="check-circle" size={17} color={colores.primario} />
      <Text style={[styles.puntoTexto, { color: colores.texto }]}>{children}</Text>
    </View>
  );
}

function Parrafo({ children }: { children: ReactNode }) {
  const { colores } = useTema();
  return <Text style={[styles.parrafo, { color: colores.textoSuave }]}>{children}</Text>;
}

export default function TerminosScreen({
  onAtras,
  onAceptar,
}: {
  onAtras: () => void;
  onAceptar: () => void;
}) {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const [aceptado, setAceptado] = useState(false);
  const [yaAceptado, setYaAceptado] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let activo = true;
    db.getFirstAsync<{ valor: string }>(
      `SELECT valor FROM settings WHERE clave = ?`,
      'terminos_aceptados'
    )
      .then((fila) => {
        if (!activo) return;
        if (fila?.valor === '1') {
          setAceptado(true);
          setYaAceptado(true);
        }
      })
      .catch(() => {
        // Si no se puede leer la preferencia, se muestra la aceptación normal.
      });
    return () => {
      activo = false;
    };
  }, [db]);

  async function aceptar() {
    if (!aceptado || guardando) return;
    setGuardando(true);
    try {
      await guardarSettingLocal(db, 'terminos_aceptados', '1');
    } catch {
      // La aceptación no debe bloquear la entrada a la app.
    }
    setGuardando(false);
    onAceptar();
  }

  return (
    <Pantalla>
      <Encabezado
        titulo="Términos y condiciones"
        subtitulo="Conoce MiCaja antes de comenzar"
        onAtras={onAtras}
      />
      <Superficie>
        <ScrollView
          contentContainerStyle={styles.contenido}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.presentacion}>
            <Image
              source={require('../../assets/logo-micaja.png')}
              style={styles.logo}
              accessible
              accessibilityLabel="Logo de MiCaja"
            />
            <Text style={[styles.nombre, { color: colores.texto }]}>MiCaja</Text>
            <Text style={[styles.version, { color: colores.textoSuave }]}>
              Versión {APP_VERSION}
            </Text>
            <Text style={[styles.entrada, { color: colores.textoSuave }]}>
              MiCaja es tu punto de venta para llevar el control diario del negocio:
              ventas, inventario, caja, reportes y capital en un solo lugar.
            </Text>
          </View>

          <Seccion icono="storefront" titulo="¿Qué puedes hacer con MiCaja?">
            <Punto>Registrar ventas y cobrar en efectivo o por transferencia.</Punto>
            <Punto>Controlar productos, precios, existencias y avisos de stock bajo.</Punto>
            <Punto>Abrir y cerrar la caja, contando el efectivo y viendo diferencias.</Punto>
            <Punto>Consultar reportes de ventas, productos más vendidos y rentabilidad.</Punto>
            <Punto>Llevar el capital del negocio y sincronizar entre tus dispositivos.</Punto>
          </Seccion>

          <Seccion icono="play-circle-outline" titulo="Cómo funciona">
            <Parrafo>
              1. Crea la cuenta del negocio y define quién será el administrador.
            </Parrafo>
            <Parrafo>
              2. Agrega tus productos, precios y la cantidad disponible en inventario.
            </Parrafo>
            <Parrafo>
              3. Abre la caja al comenzar el día y registra cada venta desde el punto de venta.
            </Parrafo>
            <Parrafo>
              4. Al terminar, cierra la caja y revisa los reportes para conocer cómo va el negocio.
            </Parrafo>
            <Parrafo>
              Puedes seguir usando MiCaja sin conexión. Cuando haya internet, la información se
              sincroniza con la cuenta del negocio.
            </Parrafo>
          </Seccion>

          <Seccion icono="gavel" titulo="Términos y condiciones">
            <Text style={[styles.subtitulo, { color: colores.texto }]}>Uso responsable</Text>
            <Parrafo>
              MiCaja es una herramienta de apoyo para la gestión del negocio. La información que
              registres —productos, precios, ventas, inventario, movimientos de caja y capital— es
              responsabilidad de quien administra el negocio. Debes revisar que los datos sean
              correctos antes de usarlos para tomar decisiones.
            </Parrafo>

            <Text style={[styles.subtitulo, { color: colores.texto }]}>Cuentas y acceso</Text>
            <Parrafo>
              Mantén en reserva tu contraseña, PIN y códigos de acceso. Las acciones realizadas
              desde una cuenta se consideran realizadas por su titular. No compartas tus datos de
              acceso y cierra la sesión cuando uses un dispositivo que no sea tuyo.
            </Parrafo>

            <Text style={[styles.subtitulo, { color: colores.texto }]}>Licencia de uso</Text>
            <Parrafo>
              Se concede un derecho de uso personal, limitado y no transferible de MiCaja para la
              operación de tu negocio. No está permitido copiar, modificar, redistribuir ni
              intentar extraer el código de la aplicación sin autorización.
            </Parrafo>

            <Text style={[styles.subtitulo, { color: colores.texto }]}>Disponibilidad y sincronización</Text>
            <Parrafo>
              La app funciona de forma local en el dispositivo. La sincronización con otros
              dispositivos y los servicios en línea depende de la conexión a internet y de la
              disponibilidad del servidor. Pueden existir mantenimientos o interrupciones
              temporales del servicio.
            </Parrafo>

            <Text style={[styles.subtitulo, { color: colores.texto }]}>Límite de responsabilidad</Text>
            <Parrafo>
              MiCaja no sustituye la contabilidad oficial ni la asesoría fiscal, legal o
              financiera. No se responde por pérdidas derivadas de datos introducidos de forma
              incorrecta, del uso indebido de la app o de la falta de respaldos del negocio.
            </Parrafo>

            <Text style={[styles.subtitulo, { color: colores.texto }]}>Cambios en los términos</Text>
            <Parrafo>
              Estos términos pueden actualizarse para reflejar mejoras de la app o cambios en el
              servicio. La versión vigente estará siempre disponible desde esta pantalla.
            </Parrafo>
          </Seccion>

          <Seccion icono="privacy-tip" titulo="Privacidad y tus datos">
            <Parrafo>
              La información del negocio se guarda en el dispositivo y se asocia a tu cuenta para
              permitir la sincronización. Se usa únicamente para que MiCaja funcione: mostrar tus
              ventas, inventario, caja y reportes. No se vende ni se comparte con terceros ajenos
              al servicio.
            </Parrafo>
            <Parrafo>
              El administrador del negocio puede ver la información registrada por sus
              trabajadores. Si desinstalas la app o cambias de dispositivo, los datos locales
              pueden perderse si no cuentas con un respaldo o con la sincronización activa.
            </Parrafo>
          </Seccion>

          <Text style={[styles.nota, { color: colores.textoSuave }]}>
            Al marcar la casilla y continuar, confirmas que leíste y aceptas estos términos y
            condiciones para usar MiCaja.
          </Text>
        </ScrollView>

        <View
          style={[
            styles.pie,
            { backgroundColor: colores.superficie, borderTopColor: colores.borde },
          ]}
        >
          <Pressable
            onPress={() => setAceptado((valor) => !valor)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: aceptado }}
            accessibilityLabel="Acepto los términos y condiciones"
            style={({ pressed }) => [styles.casillaFila, pressed && { opacity: 0.7 }]}
          >
            <MaterialIcons
              name={aceptado ? 'check-box' : 'check-box-outline-blank'}
              size={24}
              color={aceptado ? colores.primario : colores.textoSuave}
            />
            <Text style={[styles.casillaTexto, { color: colores.texto }]}>
              He leído y acepto los términos y condiciones
            </Text>
          </Pressable>
          <Boton
            titulo={yaAceptado ? 'Continuar' : 'Aceptar y continuar'}
            icono={yaAceptado ? 'arrow-forward' : 'check'}
            tamanio="lg"
            bloqueado={!aceptado}
            cargando={guardando}
            onPress={aceptar}
          />
        </View>
      </Superficie>
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  contenido: {
    padding: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  presentacion: {
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  logo: {
    width: 96,
    height: 96,
    borderRadius: 24,
  },
  nombre: {
    fontSize: typography.titulo,
    fontFamily: fuentes.display,
    marginTop: spacing.md,
  },
  version: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.medium,
    marginTop: 2,
  },
  entrada: {
    fontSize: typography.cuerpo,
    fontFamily: fuentes.regular,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  seccion: { gap: spacing.sm },
  seccionCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  seccionIcono: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seccionTitulo: {
    flex: 1,
    fontSize: typography.cuerpo,
    fontFamily: fuentes.bold,
  },
  subtitulo: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    marginTop: spacing.xs,
  },
  parrafo: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.regular,
    lineHeight: 20,
  },
  punto: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  puntoTexto: {
    flex: 1,
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.regular,
    lineHeight: 20,
  },
  nota: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.regular,
    lineHeight: 20,
    textAlign: 'center',
    paddingHorizontal: spacing.sm,
  },
  pie: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  casillaFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  casillaTexto: {
    flex: 1,
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.medium,
    lineHeight: 19,
  },
});

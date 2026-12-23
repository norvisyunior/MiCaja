import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { registrarCuenta } from '../api/cliente';
import { CLAVE_FINGERPRINT_DISPOSITIVO, CLAVE_ROL_ACTIVACION } from '../api/config';
import {
  APP_VERSION,
  guardarActivacion,
  guardarSesionSinLicencia,
  nombreDispositivoPorDefecto,
  plataformaActual,
  reiniciarLicenciaDelNegocio,
} from '../sync/activacion';
import { obtenerFingerprintDispositivo } from '../sync/fingerprint';
import { crearUsuario, existeNombreUsuario } from '../db/repos/catalogo';
import { guardarSetting } from '../db/repos/settings';
import { useSesion } from '../store/sesion';
import { useTema } from '../store/tema';
import type { Usuario } from '../types';
import {
  Boton,
  Campo,
  Encabezado,
  Exito,
  Pantalla,
  Superficie,
  TarjetaAviso,
} from '../components/UI';
import { PantallaCodigoRecuperacion } from '../components/CodigoRecuperacion';
import { fuentes, radius, spacing, typography } from '../theme';
import { esPinValido } from '../utils/pin';
import {
  esUsuarioValido,
  generarUsuarioDesdeNombre,
  normalizarUsuario,
} from '../utils/usuario';

function mensajeDeError(error: unknown): string {
  return error instanceof Error ? error.message : 'No se pudo completar el registro.';
}

export default function RegistroScreen({
  onAtras,
  onIniciarSesion,
  onConfigurarLocal,
}: {
  onAtras: () => void;
  onIniciarSesion: () => void;
  onConfigurarLocal: () => void;
}) {
  const db = useSQLiteContext();
  const iniciar = useSesion((s) => s.iniciar);
  const { colores } = useTema();

  const [nombreNegocio, setNombreNegocio] = useState('');
  const [propietario, setPropietario] = useState('');
  const [usuario, setUsuario] = useState('');
  const [usuarioTocado, setUsuarioTocado] = useState(false);
  const [pin, setPin] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [usuarioCreado, setUsuarioCreado] = useState<Usuario | null>(null);
  const [codigoRecuperacion, setCodigoRecuperacion] = useState<string | null>(null);
  const [mostrarPin, setMostrarPin] = useState(false);
  const [cuentaCreadaAceptada, setCuentaCreadaAceptada] = useState(false);
  const [pruebaGratisActiva, setPruebaGratisActiva] = useState(false);

  const usuarioLimpio = normalizarUsuario(usuario);
  const negocioLimpio = nombreNegocio.trim();
  const adminLimpio = propietario.trim();

  function validar(): boolean {
    if (!negocioLimpio) {
      setError('Escribe el nombre de tu negocio.');
      return false;
    }
    if (!adminLimpio) {
      setError('Escribe el nombre del administrador.');
      return false;
    }
    if (!esUsuarioValido(usuarioLimpio)) {
      setError('El usuario debe tener de 3 a 20 caracteres: letras, números, punto, guion o guion bajo.');
      return false;
    }
    if (!esPinValido(pin)) {
      setError('La contraseña debe tener exactamente 4 dígitos.');
      return false;
    }
    if (pin !== confirmacion) {
      setError('Las dos contraseñas no coinciden.');
      return false;
    }
    return true;
  }

  async function crearAdministrador(nombreNegocioRegistrado: string) {
    if (await existeNombreUsuario(db, usuarioLimpio)) {
      throw new Error('Ese nombre de usuario ya está en uso en este dispositivo.');
    }

    await guardarSetting(db, 'nombre_negocio', nombreNegocioRegistrado || negocioLimpio);
    const { id, codigoRecuperacion: codigo } = await crearUsuario(db, {
      nombre: adminLimpio,
      usuario: usuarioLimpio,
      rol: 'admin',
      activo: true,
      pin,
    });
    setUsuarioCreado({
      id,
      nombre: adminLimpio,
      usuario: usuarioLimpio,
      rol: 'admin',
      activo: true,
    });
    setCodigoRecuperacion(codigo);
  }

  async function crearCuenta() {
    if (guardando) return;
    if (!validar()) return;

    setError(null);
    setGuardando(true);

    try {
      if (await existeNombreUsuario(db, usuarioLimpio)) {
        setError('Ese nombre de usuario ya está en uso en este dispositivo.');
        return;
      }

      const fingerprint = await obtenerFingerprintDispositivo(db);
      // El backend nuevo entrega la licencia firmada de prueba gratis de 7
      // días ya activa. Si el servidor es anterior, el negocio queda pendiente
      // hasta que el administrador lo active.
      const registro = await registrarCuenta(db, {
        nombre: negocioLimpio,
        propietario: adminLimpio,
        fingerprint,
        nombreDispositivo: await nombreDispositivoPorDefecto(db),
        plataforma: plataformaActual(),
        appVersion: APP_VERSION,
      });

      await reiniciarLicenciaDelNegocio(db);
      const conPrueba = Boolean(registro.licenciaToken);
      if (conPrueba) {
        await guardarActivacion(db, {
          token: registro.token,
          licencia: registro.licenciaToken!,
          empresa: registro.empresa,
          dispositivo: registro.dispositivo,
          venceEn: registro.venceEn ?? registro.licencia.vence_en,
          features: registro.features ?? registro.licencia.features ?? [],
        });
      } else {
        await guardarSesionSinLicencia(db, {
          token: registro.token,
          empresa: registro.empresa,
          dispositivo: registro.dispositivo,
          estadoLicencia: registro.estadoLicencia ?? registro.licencia.estado,
        });
      }
      setPruebaGratisActiva(conPrueba);
      await guardarSetting(db, CLAVE_FINGERPRINT_DISPOSITIVO, fingerprint);
      await guardarSetting(db, CLAVE_ROL_ACTIVACION, 'propietario');
      await crearAdministrador(registro.empresa.nombre);
    } catch (fallo) {
      setError(mensajeDeError(fallo));
    } finally {
      setGuardando(false);
    }
  }

  if (codigoRecuperacion && usuarioCreado && !cuentaCreadaAceptada) {
    return (
      <Pantalla>
        <Encabezado titulo="Cuenta creada" />
        <Superficie>
          <ScrollView contentContainerStyle={styles.contenidoExito}>
            <Exito
              titulo="¡Cuenta creada!"
              mensaje={
                pruebaGratisActiva
                  ? 'Tu negocio ya está activo con una prueba gratis de 7 días.'
                  : 'Tu negocio ha sido registrado correctamente.'
              }
            >
              {pruebaGratisActiva ? (
                <TarjetaAviso
                  icono="card-giftcard"
                  titulo="Prueba gratis de 7 días"
                  mensaje="Incluye todas las funciones desde ahora. Al terminar la prueba podrás consultar tus datos y renovar la licencia para seguir vendiendo."
                  tono="info"
                />
              ) : (
                <TarjetaAviso
                  icono="warning"
                  titulo="Licencia pendiente"
                  mensaje="Tu negocio quedó registrado, pero la licencia aún no está activada. Podrás consultar tus datos, pero no vender hasta que se active."
                  tono="advertencia"
                />
              )}
              <Boton
                titulo="Entrar"
                tamanio="lg"
                onPress={() => setCuentaCreadaAceptada(true)}
                estilo={{ marginTop: spacing.lg }}
              />
            </Exito>
          </ScrollView>
        </Superficie>
      </Pantalla>
    );
  }

  if (codigoRecuperacion && usuarioCreado) {
    return (
      <PantallaCodigoRecuperacion
        nombre={usuarioCreado.nombre}
        codigo={codigoRecuperacion}
        textoBoton="Entrar a la caja"
        onContinuar={() => iniciar(usuarioCreado)}
      />
    );
  }

  return (
    <Pantalla>
      <Encabezado titulo="Crear cuenta" onAtras={onAtras} />
      <Superficie>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.contenido}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Image
              source={require('../../assets/logo-micaja.png')}
              style={styles.logoMarca}
              accessible
              accessibilityLabel="Logo de MiCaja"
            />
            <Text style={[styles.titulo, { color: colores.texto }]}>Crear cuenta</Text>
            <Text style={[styles.subtitulo, { color: colores.textoSuave }]}>
              Registra tu negocio para comenzar
            </Text>

            <View style={styles.form}>
              <Campo
                etiqueta="Nombre del negocio"
                valor={nombreNegocio}
                onChange={setNombreNegocio}
                placeholder="Ej.: Bodega La Esquina"
                icono="storefront"
                autoFocus
              />
              <Campo
                etiqueta="Nombre del administrador"
                valor={propietario}
                onChange={(texto) => {
                  setPropietario(texto);
                  if (!usuarioTocado) setUsuario(generarUsuarioDesdeNombre(texto));
                }}
                placeholder="Ej.: María"
                icono="person"
              />
              <Campo
                etiqueta="Usuario de acceso"
                valor={usuario}
                onChange={(texto) => {
                  setUsuarioTocado(true);
                  setUsuario(texto.replace(/\s/g, '').toLowerCase());
                }}
                placeholder="Ej.: usuario123"
                icono="alternate-email"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                maxLength={20}
              />
              <Campo
                etiqueta="Contraseña *"
                valor={pin}
                onChange={(texto) => {
                  const limpio = texto.replace(/\D/g, '').slice(0, 4);
                  setPin(limpio);
                  setConfirmacion(limpio);
                }}
                placeholder="4 dígitos"
                teclado="numeric"
                seguro={!mostrarPin}
                maxLength={4}
                icono="lock"
                autoComplete="new-password"
                derecha={
                  <Pressable
                    onPress={() => setMostrarPin((v) => !v)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={mostrarPin ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    style={({ pressed }) => [styles.ojo, pressed && { opacity: 0.55 }]}
                  >
                    <MaterialIcons
                      name={mostrarPin ? 'visibility-off' : 'visibility'}
                      size={20}
                      color={colores.textoSuave}
                    />
                  </Pressable>
                }
              />
              <View style={styles.ayudaPinFila}>
                <MaterialIcons name="info-outline" size={13} color={colores.textoSuave} />
                <Text style={[styles.ayudaPin, { color: colores.textoSuave }]}>
                  Obligatorio. Solo números, exactamente 4 dígitos.
                </Text>
              </View>

              {error ? (
                <View style={[styles.error, { backgroundColor: colores.peligroSuave }]}>
                  <MaterialIcons name="error-outline" size={18} color={colores.peligro} />
                  <Text style={[styles.errorTexto, { color: colores.peligro }]}>{error}</Text>
                </View>
              ) : null}

              <Boton
                titulo="Crear cuenta"
                tamanio="lg"
                cargando={guardando}
                onPress={crearCuenta}
                estilo={{ marginTop: spacing.sm }}
              />

              <Text style={[styles.terminos, { color: colores.textoSuave }]}>
                Al continuar aceptas nuestros Términos y Condiciones
              </Text>

              <Boton
                titulo="Ya tengo una cuenta"
                icono="login"
                variante="secundario"
                tamanio="md"
                onPress={onIniciarSesion}
                estilo={{ marginTop: spacing.md }}
              />

              <Boton
                titulo="Configurar sin conexión"
                icono="wifi-off"
                variante="fantasma"
                tamanio="sm"
                onPress={onConfigurarLocal}
                estilo={{ marginTop: spacing.sm }}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Superficie>
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  contenido: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  logoMarca: {
    width: 84,
    height: 84,
    borderRadius: 19,
    alignSelf: 'center',
  },
  titulo: {
    fontSize: typography.titulo,
    fontFamily: fuentes.display,
    marginTop: spacing.md,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  subtitulo: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.regular,
    marginTop: spacing.xs,
    textAlign: 'center',
    lineHeight: 20,
  },
  contenidoExito: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl,
  },
  ojo: { padding: spacing.xs },
  ayudaPinFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: -spacing.xs,
    marginBottom: spacing.sm,
    paddingHorizontal: 4,
  },
  ayudaPin: {
    flex: 1,
    fontSize: typography.micro,
    fontFamily: fuentes.regular,
    lineHeight: 16,
  },
  terminos: {
    fontSize: typography.micro,
    fontFamily: fuentes.regular,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  form: {
    marginTop: spacing.lg,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  errorTexto: {
    flex: 1,
    fontFamily: fuentes.semibold,
    fontSize: typography.cuerpoChico,
    lineHeight: 18,
  },
});

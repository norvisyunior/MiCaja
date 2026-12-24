import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { crearUsuario, existeNombreUsuario } from '../db/repos/catalogo';
import { guardarSetting } from '../db/repos/settings';
import { CLAVE_CODIGO_PENDIENTE, CLAVE_ROL_ACTIVACION, leerSetting } from '../api/config';
import { consultarDisponibilidadDispositivo } from '../sync/disponibilidadUsuario';
import { useSesion } from '../store/sesion';
import { useTema } from '../store/tema';
import type { Rol, Usuario } from '../types';
import {
  Boton,
  Campo,
  Encabezado,
  Pantalla,
  Superficie,
} from '../components/UI';
import { PantallaCodigoRecuperacion } from '../components/CodigoRecuperacion';
import { fuentes, radius, spacing, typography } from '../theme';
import { esPinValido } from '../utils/pin';
import {
  esUsuarioValido,
  generarUsuarioDesdeCorreo,
  generarUsuarioDesdeNombre,
  normalizarUsuario,
} from '../utils/usuario';

const MENSAJE_USUARIO_OCUPADO = 'Ese nombre de usuario ya está en uso. Elige otro.';

/**
 * Configuración inicial del dispositivo de un trabajador invitado: solo
 * crea su cuenta local con rol dependiente; los datos del negocio llegan
 * con la sincronización.
 */
export default function TrabajadorSetupScreen({ onListo }: { onListo?: () => void }) {
  const db = useSQLiteContext();
  const iniciar = useSesion((s) => s.iniciar);
  const { colores } = useTema();

  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [usuario, setUsuario] = useState('');
  const [usuarioTocado, setUsuarioTocado] = useState(false);
  const [pin, setPin] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [rol, setRol] = useState<Rol>('dependiente');
  const [usuarioCreado, setUsuarioCreado] = useState<Usuario | null>(null);
  const [codigoRecuperacion, setCodigoRecuperacion] = useState<string | null>(null);

  const usuarioLimpio = normalizarUsuario(usuario);
  const usuarioSugerido = generarUsuarioDesdeCorreo(correo);

  // La invitación puede ser de administrador o de dependiente: la cuenta
  // local debe crearse con el mismo rol que asignó el negocio.
  useEffect(() => {
    leerSetting(db, CLAVE_ROL_ACTIVACION)
      .then((guardado) => setRol(guardado === 'admin' ? 'admin' : 'dependiente'))
      .catch(() => undefined);
  }, [db]);

  async function comenzar() {
    if (guardando) return;

    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) {
      setError('Escribe tu nombre.');
      return;
    }
    if (!esUsuarioValido(usuarioLimpio)) {
      setError('El usuario debe tener de 3 a 20 caracteres: letras, números, punto, guion o guion bajo.');
      return;
    }
    if (!esPinValido(pin)) {
      setError('La contraseña debe tener exactamente 4 dígitos.');
      return;
    }
    if (pin !== confirmacion) {
      setError('Las dos contraseñas no coinciden.');
      return;
    }

    setError(null);
    setGuardando(true);
    try {
      if (await existeNombreUsuario(db, usuarioLimpio)) {
        setError(MENSAJE_USUARIO_OCUPADO);
        return;
      }
      if ((await consultarDisponibilidadDispositivo(db, usuarioLimpio)) === 'ocupado') {
        setError(MENSAJE_USUARIO_OCUPADO);
        return;
      }
      const { id, codigoRecuperacion: codigo } = await crearUsuario(db, {
        nombre: nombreLimpio,
        usuario: usuarioLimpio,
        rol,
        activo: true,
        pin,
      });
      setUsuarioCreado({
        id,
        nombre: nombreLimpio,
        usuario: usuarioLimpio,
        rol,
        activo: true,
      });
      setCodigoRecuperacion(codigo);
    } catch (fallo) {
      setError(
        fallo instanceof Error && fallo.message.includes('USUARIO_DUPLICADO')
          ? MENSAJE_USUARIO_OCUPADO
          : 'No se pudo crear tu cuenta. Intenta de nuevo.'
      );
    } finally {
      setGuardando(false);
    }
  }

  async function continuar() {
    if (!usuarioCreado) return;
    // La activación terminó: el código pendiente ya no hace falta.
    await guardarSetting(db, CLAVE_CODIGO_PENDIENTE, '');
    iniciar(usuarioCreado);
    onListo?.();
  }

  if (codigoRecuperacion && usuarioCreado) {
    return (
      <PantallaCodigoRecuperacion
        nombre={usuarioCreado.nombre}
        codigo={codigoRecuperacion}
        textoBoton="Entrar a la caja"
        onContinuar={() => {
          void continuar();
        }}
      />
    );
  }

  return (
    <Pantalla>
      <Encabezado titulo="Crea tu cuenta" />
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
            <View style={[styles.logo, { backgroundColor: colores.primarioSuave }]}>
              <MaterialIcons name="badge" size={30} color={colores.primario} />
            </View>
            <Text style={[styles.titulo, { color: colores.texto }]}>
              {rol === 'admin' ? 'Cuenta de administrador' : 'Cuenta de dependiente'}
            </Text>
            <Text style={[styles.subtitulo, { color: colores.textoSuave }]}>
              Este dispositivo quedó unido al negocio. Crea tu usuario para usar la caja.
            </Text>

            <View style={styles.form}>
              <Campo
                etiqueta="Tu nombre"
                valor={nombre}
                onChange={(texto) => {
                  setNombre(texto);
                  if (!usuarioTocado) setUsuario(generarUsuarioDesdeNombre(texto));
                }}
                placeholder="Ej.: Carlos"
                icono="person"
                autoFocus
              />
              <Campo
                etiqueta="Correo electrónico (opcional)"
                valor={correo}
                onChange={(texto) => {
                  setCorreo(texto);
                  if (error) setError(null);
                }}
                placeholder="Ej.: carlos@correo.com"
                icono="email"
                teclado="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
              />
              <Campo
                etiqueta="Usuario de acceso"
                valor={usuario}
                onChange={(texto) => {
                  setUsuarioTocado(true);
                  setUsuario(texto.replace(/\s/g, '').toLowerCase());
                  if (error) setError(null);
                }}
                placeholder="Ej.: carlos"
                icono="alternate-email"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                maxLength={20}
              />
              {usuarioSugerido && usuarioSugerido !== usuarioLimpio ? (
                <Boton
                  titulo={`Usar inicio del correo: ${usuarioSugerido}`}
                  icono="alternate-email"
                  variante="secundario"
                  tamanio="sm"
                  onPress={() => {
                    setUsuario(usuarioSugerido);
                    setUsuarioTocado(true);
                    setError(null);
                  }}
                  estilo={{ marginTop: -spacing.xs, marginBottom: spacing.md }}
                />
              ) : null}
              <Campo
                etiqueta="Contraseña (4 dígitos)"
                valor={pin}
                onChange={(texto) => setPin(texto.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                teclado="numeric"
                seguro
                maxLength={4}
                icono="lock"
                autoComplete="new-password"
              />
              <Campo
                etiqueta="Confirmar contraseña"
                valor={confirmacion}
                onChange={(texto) => setConfirmacion(texto.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                teclado="numeric"
                seguro
                maxLength={4}
                icono="lock-outline"
                autoComplete="new-password"
              />

              {error ? (
                <View style={[styles.error, { backgroundColor: colores.peligroSuave }]}>
                  <MaterialIcons name="error-outline" size={18} color={colores.peligro} />
                  <Text style={[styles.errorTexto, { color: colores.peligro }]}>{error}</Text>
                </View>
              ) : null}

              <Boton
                titulo="Empezar"
                icono="arrow-forward"
                tamanio="lg"
                cargando={guardando}
                onPress={comenzar}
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
  logo: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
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

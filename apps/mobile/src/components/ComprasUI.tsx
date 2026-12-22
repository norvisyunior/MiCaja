import { Fragment, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useTema } from '../store/tema';
import {
  fuentes,
  gradientes,
  radius,
  sombraTarjeta,
  spacing,
  typography,
} from '../theme';
import { Gradiente, type NombreIcono } from './UI';
import { formatearDinero } from '../utils/fechas';

export type PasoCompra = 1 | 2 | 3;

const PASOS: { numero: PasoCompra; etiqueta: string }[] = [
  { numero: 1, etiqueta: 'Productos' },
  { numero: 2, etiqueta: 'Pago' },
  { numero: 3, etiqueta: 'Confirmación' },
];

/** Indicador horizontal de los tres pasos del flujo de compra. */
export function PasosCompra({ paso }: { paso: PasoCompra }) {
  const { colores } = useTema();
  return (
    <View style={styles.pasos} accessibilityRole="progressbar">
      {PASOS.map((p, indice) => {
        const completado = p.numero < paso;
        const activo = p.numero === paso;
        const encendido = completado || activo;
        return (
          <Fragment key={p.numero}>
            {indice > 0 ? (
              <View
                style={[
                  styles.pasoLinea,
                  { backgroundColor: p.numero <= paso ? colores.primario : colores.borde },
                ]}
              />
            ) : null}
            <View style={styles.paso}>
              <View
                style={[
                  styles.pasoCirculo,
                  {
                    backgroundColor: encendido ? colores.primario : colores.superficieSuave,
                    borderColor: encendido ? colores.primario : colores.borde,
                  },
                ]}
              >
                {completado ? (
                  <MaterialIcons name="check" size={14} color="#FFFFFF" />
                ) : (
                  <Text
                    style={[
                      styles.pasoNumero,
                      { color: activo ? '#FFFFFF' : colores.textoSuave },
                    ]}
                  >
                    {p.numero}
                  </Text>
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.pasoEtiqueta,
                  {
                    color: activo
                      ? colores.primario
                      : completado
                        ? colores.texto
                        : colores.textoSuave,
                    fontFamily: activo ? fuentes.semibold : fuentes.medium,
                  },
                ]}
              >
                {p.etiqueta}
              </Text>
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

/** Tarjeta compacta de saldo disponible (efectivo o transferencia). */
export function TarjetaSaldo({
  icono,
  etiqueta,
  valor,
  simbolo,
  estilo,
}: {
  icono: NombreIcono;
  etiqueta: string;
  valor: number;
  simbolo: string;
  estilo?: StyleProp<ViewStyle>;
}) {
  const { colores } = useTema();
  return (
    <View
      style={[
        styles.saldo,
        {
          backgroundColor: colores.superficie,
          borderColor: colores.borde,
          ...sombraTarjeta(colores),
        },
        estilo,
      ]}
    >
      <View style={[styles.saldoIcono, { backgroundColor: colores.primarioSuave }]}>
        <MaterialIcons name={icono} size={18} color={colores.primario} />
      </View>
      <Text style={[styles.saldoEtiqueta, { color: colores.textoSuave }]} numberOfLines={1}>
        {etiqueta}
      </Text>
      <Text
        style={[styles.saldoValor, { color: valor < 0 ? colores.peligro : colores.texto }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.62}
      >
        {formatearDinero(valor, simbolo)}
      </Text>
    </View>
  );
}

function useEscalaPresion(): {
  escala: Animated.Value;
  onPressIn: () => void;
  onPressOut: () => void;
} {
  const escala = useRef(new Animated.Value(1)).current;
  return {
    escala,
    onPressIn: () =>
      Animated.timing(escala, {
        toValue: 0.975,
        duration: 90,
        useNativeDriver: true,
      }).start(),
    onPressOut: () =>
      Animated.spring(escala, {
        toValue: 1,
        useNativeDriver: true,
        speed: 22,
        bounciness: 4,
      }).start(),
  };
}

/** Acción destacada (hero) para iniciar una nueva compra. */
export function TarjetaNuevaCompra({
  onPress,
  estilo,
}: {
  onPress: () => void;
  estilo?: StyleProp<ViewStyle>;
}) {
  const { colores } = useTema();
  const { escala, onPressIn, onPressOut } = useEscalaPresion();
  return (
    <Animated.View
      style={[
        {
          borderRadius: radius.accion,
          transform: [{ scale: escala }],
          shadowColor: colores.primario,
          shadowOpacity: 0.32,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 8 },
          elevation: 5,
        },
        estilo,
      ]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Nueva compra"
        style={{ borderRadius: radius.accion, overflow: 'hidden' }}
      >
        <Gradiente
          colores={gradientes.cta}
          inicio={{ x: 0, y: 0 }}
          fin={{ x: 1, y: 1 }}
          estilo={styles.hero}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.heroIcono}>
              <MaterialIcons name="add-shopping-cart" size={22} color="#FFFFFF" />
            </View>
            <Text style={styles.heroTitulo}>Nueva compra</Text>
            <Text style={styles.heroDesc}>Registra productos y actualiza tu inventario.</Text>
          </View>
          <View style={styles.heroFlecha}>
            <MaterialIcons name="arrow-forward" size={20} color="#FFFFFF" />
          </View>
        </Gradiente>
      </Pressable>
    </Animated.View>
  );
}

/** Fila-tarjeta con icono, título, descripción e indicador de navegación. */
export function AccionCompras({
  icono,
  titulo,
  descripcion,
  colorIcono,
  colorFondo,
  onPress,
  estilo,
}: {
  icono: NombreIcono;
  titulo: string;
  descripcion: string;
  colorIcono?: string;
  colorFondo?: string;
  onPress: () => void;
  estilo?: StyleProp<ViewStyle>;
}) {
  const { colores } = useTema();
  const { escala, onPressIn, onPressOut } = useEscalaPresion();
  const tinte = colorIcono ?? colores.primario;
  const fondo = colorFondo ?? colores.primarioSuave;
  return (
    <Animated.View style={[{ transform: [{ scale: escala }] }, estilo]}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        accessibilityRole="button"
        accessibilityLabel={titulo}
        accessibilityHint={descripcion}
        style={[
          styles.accion,
          {
            backgroundColor: colores.superficie,
            borderColor: colores.borde,
            ...sombraTarjeta(colores),
          },
        ]}
      >
        <View style={[styles.accionIcono, { backgroundColor: fondo }]}>
          <MaterialIcons name={icono} size={22} color={tinte} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.accionTitulo, { color: colores.texto }]} numberOfLines={1}>
            {titulo}
          </Text>
          <Text style={[styles.accionDesc, { color: colores.textoSuave }]} numberOfLines={2}>
            {descripcion}
          </Text>
        </View>
        <MaterialIcons name="chevron-right" size={22} color={colores.textoSuave} />
      </Pressable>
    </Animated.View>
  );
}

/** Campo compacto integrado dentro de tarjetas (costo unitario, etc.). */
export function CampoCompacto({
  etiqueta,
  valor,
  onChange,
  icono,
  teclado,
  placeholder,
  sufijo,
  maxLength,
}: {
  etiqueta?: string;
  valor: string;
  onChange: (texto: string) => void;
  icono?: NombreIcono;
  teclado?: KeyboardTypeOptions;
  placeholder?: string;
  sufijo?: string;
  maxLength?: number;
}) {
  const { colores } = useTema();
  const [enfocado, setEnfocado] = useState(false);
  return (
    <View
      style={[
        styles.campo,
        {
          backgroundColor: colores.superficieSuave,
          borderColor: enfocado ? colores.primario : colores.borde,
        },
      ]}
    >
      {icono ? (
        <MaterialIcons name={icono} size={17} color={colores.primario} />
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {etiqueta ? (
          <Text style={[styles.campoEtiqueta, { color: colores.textoSuave }]} numberOfLines={1}>
            {etiqueta}
          </Text>
        ) : null}
        <TextInput
          value={valor}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={colores.textoSuave}
          keyboardType={teclado}
          maxLength={maxLength}
          underlineColorAndroid="transparent"
          cursorColor={colores.primario}
          selectionColor={colores.primario}
          onFocus={() => setEnfocado(true)}
          onBlur={() => setEnfocado(false)}
          style={[
            styles.campoInput,
            { color: colores.texto, paddingTop: etiqueta ? 0 : 9 },
          ]}
        />
      </View>
      {sufijo ? (
        <Text style={[styles.campoSufijo, { color: colores.textoSuave }]}>{sufijo}</Text>
      ) : null}
    </View>
  );
}

/** Tarjeta de selección para método de pago. */
export function OpcionPago({
  icono,
  titulo,
  descripcion,
  seleccionado,
  deshabilitado,
  etiquetaExtra,
  onPress,
}: {
  icono: NombreIcono;
  titulo: string;
  descripcion: string;
  seleccionado: boolean;
  deshabilitado?: boolean;
  etiquetaExtra?: string;
  onPress: () => void;
}) {
  const { colores } = useTema();
  const { escala, onPressIn, onPressOut } = useEscalaPresion();
  return (
    <Animated.View style={{ transform: [{ scale: deshabilitado ? 1 : escala }] }}>
      <Pressable
        onPress={deshabilitado ? undefined : onPress}
        onPressIn={deshabilitado ? undefined : onPressIn}
        onPressOut={deshabilitado ? undefined : onPressOut}
        disabled={deshabilitado}
        accessibilityRole="radio"
        accessibilityState={{ selected: seleccionado, disabled: deshabilitado }}
        accessibilityLabel={titulo}
        accessibilityHint={descripcion}
        style={[
          styles.opcion,
          {
            backgroundColor: seleccionado ? colores.primarioSuave : colores.superficie,
            borderColor: seleccionado ? colores.primario : colores.borde,
            opacity: deshabilitado ? 0.55 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.opcionIcono,
            {
              backgroundColor: seleccionado ? colores.primario : colores.superficieSuave,
            },
          ]}
        >
          <MaterialIcons
            name={icono}
            size={20}
            color={seleccionado ? '#FFFFFF' : colores.textoSuave}
          />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text
              style={[
                styles.opcionTitulo,
                { color: seleccionado ? colores.primario : colores.texto },
              ]}
              numberOfLines={1}
            >
              {titulo}
            </Text>
            {etiquetaExtra ? (
              <View
                style={[
                  styles.opcionEtiqueta,
                  { backgroundColor: colores.superficieSuave, borderColor: colores.borde },
                ]}
              >
                <Text style={[styles.opcionEtiquetaTexto, { color: colores.textoSuave }]}>
                  {etiquetaExtra}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.opcionDesc, { color: colores.textoSuave }]} numberOfLines={1}>
            {descripcion}
          </Text>
        </View>
        <View
          style={[
            styles.opcionRadio,
            {
              borderColor: seleccionado ? colores.primario : colores.borde,
              backgroundColor: seleccionado ? colores.primario : 'transparent',
            },
          ]}
        >
          {seleccionado ? <MaterialIcons name="check" size={14} color="#FFFFFF" /> : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** Pequeño aviso informativo con icono. */
export function NotaCompras({
  icono = 'info-outline',
  texto,
}: {
  icono?: NombreIcono;
  texto: string;
}) {
  const { colores } = useTema();
  return (
    <View
      style={[
        styles.nota,
        { backgroundColor: colores.superficieSuave, borderColor: colores.borde },
      ]}
    >
      <MaterialIcons name={icono} size={17} color={colores.primario} />
      <Text style={[styles.notaTexto, { color: colores.textoSuave }]}>{texto}</Text>
    </View>
  );
}

export const estilosCompras = StyleSheet.create({
  contenido: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl },
  seccion: {
    fontSize: typography.destacado,
    fontFamily: fuentes.display,
    letterSpacing: -0.3,
  },
  seccionNota: {
    fontSize: typography.micro,
    fontFamily: fuentes.regular,
    marginTop: 2,
  },
  fila: { flexDirection: 'row', gap: spacing.sm },
  vacio: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.regular,
    textAlign: 'center',
    lineHeight: 20,
    paddingVertical: spacing.md,
  },
});

const styles = StyleSheet.create({
  pasos: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  paso: { alignItems: 'center', gap: 5, paddingHorizontal: 4 },
  pasoLinea: { flex: 1, height: 2, borderRadius: 2, marginTop: 10 },
  pasoCirculo: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasoNumero: {
    fontSize: 11,
    fontFamily: fuentes.semibold,
    lineHeight: 13,
  },
  pasoEtiqueta: {
    fontSize: 10.5,
    letterSpacing: 0.1,
  },

  saldo: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.tarjeta,
    padding: spacing.sm + 2,
    gap: 4,
    minWidth: 0,
  },
  saldoIcono: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  saldoEtiqueta: {
    fontSize: 10.5,
    fontFamily: fuentes.medium,
  },
  saldoValor: {
    fontSize: typography.destacado,
    fontFamily: fuentes.display,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },

  hero: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    minHeight: 132,
  },
  heroIcono: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  heroTitulo: {
    fontSize: typography.subtitulo,
    fontFamily: fuentes.display,
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  heroDesc: {
    fontSize: typography.micro,
    fontFamily: fuentes.regular,
    color: 'rgba(255,255,255,0.82)',
    lineHeight: 16,
    marginTop: 2,
  },
  heroFlecha: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  accion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    borderWidth: 1,
    borderRadius: radius.tarjeta,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 13,
  },
  accionIcono: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accionTitulo: {
    fontSize: typography.cuerpo,
    fontFamily: fuentes.semibold,
    letterSpacing: -0.1,
  },
  accionDesc: {
    fontSize: 11.5,
    fontFamily: fuentes.regular,
    lineHeight: 16,
    marginTop: 1,
  },

  campo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    minHeight: 46,
  },
  campoEtiqueta: {
    fontSize: 9.5,
    fontFamily: fuentes.medium,
    letterSpacing: 0.2,
  },
  campoInput: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
    paddingBottom: 8,
    minHeight: 24,
  },
  campoSufijo: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.medium,
  },

  opcion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    borderWidth: 1.5,
    borderRadius: radius.tarjeta,
    padding: spacing.sm + 2,
  },
  opcionIcono: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  opcionTitulo: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.semibold,
  },
  opcionDesc: {
    fontSize: 11,
    fontFamily: fuentes.regular,
    marginTop: 2,
  },
  opcionEtiqueta: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  opcionEtiquetaTexto: {
    fontSize: 9,
    fontFamily: fuentes.medium,
    letterSpacing: 0.2,
  },
  opcionRadio: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },

  nota: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  notaTexto: {
    flex: 1,
    fontSize: 11.5,
    fontFamily: fuentes.regular,
    lineHeight: 17,
  },
});

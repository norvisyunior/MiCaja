import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useTema } from '../store/tema';
import {
  Boton,
  Encabezado,
  Pantalla,
  Superficie,
  Tarjeta,
} from '../components/UI';
import { estilosCompras, NotaCompras } from '../components/ComprasUI';
import { fuentes, radius, spacing, typography } from '../theme';
import type { ParamListRaiz } from '../navigation';

export default function ComprasProveedoresScreen() {
  const { colores } = useTema();
  const navigation = useNavigation<NativeStackNavigationProp<ParamListRaiz>>();

  return (
    <Pantalla>
      <Encabezado
        titulo="Proveedores"
        subtitulo="Gestiona tus proveedores"
        onAtras={() => navigation.goBack()}
      />
      <Superficie>
        <ScrollView
          contentContainerStyle={[estilosCompras.contenido, styles.contenido]}
          showsVerticalScrollIndicator={false}
        >
          <Tarjeta estilo={styles.hero}>
            <View style={[styles.circulo, { backgroundColor: colores.primarioSuave }]}>
              <MaterialIcons name="local-shipping" size={38} color={colores.primario} />
            </View>
            <Text style={[styles.titulo, { color: colores.texto }]}>Próximamente</Text>
            <Text style={[styles.descripcion, { color: colores.textoSuave }]}>
              Estamos preparando la gestión de proveedores para que puedas guardar contactos,
              compras frecuentes y datos de reposición.
            </Text>
          </Tarjeta>

          <NotaCompras texto="Mientras tanto, puedes registrar tus compras desde Nueva compra y revisar el historial." />

          <Boton
            titulo="Volver a Compras"
            icono="arrow-back"
            onPress={() => navigation.popTo('Compras')}
          />
        </ScrollView>
      </Superficie>
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  contenido: { flexGrow: 1, justifyContent: 'center' },
  hero: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  circulo: {
    width: 88,
    height: 88,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  titulo: {
    fontSize: typography.tituloHoja,
    fontFamily: fuentes.display,
    letterSpacing: -0.4,
  },
  descripcion: {
    fontSize: typography.cuerpoChico,
    fontFamily: fuentes.regular,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 320,
  },
});

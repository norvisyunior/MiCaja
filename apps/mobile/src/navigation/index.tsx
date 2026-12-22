import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator, type BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import HomeScreen from '../screens/HomeScreen';
import PosScreen from '../screens/PosScreen';
import HistorialScreen from '../screens/HistorialScreen';
import ResumenScreen from '../screens/ResumenScreen';
import ConfigScreen from '../screens/ConfigScreen';
import ProductosScreen from '../screens/ProductosScreen';
import RentabilidadScreen from '../screens/RentabilidadScreen';
import ComprasScreen from '../screens/ComprasScreen';
import ComprasNuevaScreen from '../screens/ComprasNuevaScreen';
import ComprasDetalleScreen from '../screens/ComprasDetalleScreen';
import ComprasPagoScreen from '../screens/ComprasPagoScreen';
import ComprasHistorialScreen from '../screens/ComprasHistorialScreen';
import ComprasProveedoresScreen from '../screens/ComprasProveedoresScreen';
import ComprasReportesScreen from '../screens/ComprasReportesScreen';
import CapitalScreen from '../screens/CapitalScreen';
import CapitalDetalleScreen from '../screens/CapitalDetalleScreen';
import MovimientoCapitalScreen from '../screens/MovimientoCapitalScreen';
import CierreScreen from '../screens/CierreScreen';
import HistorialCierresScreen from '../screens/HistorialCierresScreen';
import { Gradiente } from '../components/UI';
import { useTema } from '../store/tema';
import { fuentes, gradientes, radius, typography } from '../theme';

export type ParamListRaiz = {
  Principal: undefined;
  Productos: undefined;
  Historial: undefined;
  HistorialCierres: undefined;
  Resumen: undefined;
  Capital: undefined;
  CapitalDetalle: { tipo: 'efectivo' | 'digital' | 'inventario' };
  MovimientoCapital: { movimientoId?: number } | undefined;
  Rentabilidad: undefined;
  Compras: undefined;
  ComprasNueva: undefined;
  ComprasDetalle: undefined;
  ComprasPago: undefined;
  ComprasHistorial: undefined;
  ComprasProveedores: undefined;
  ComprasReportes: undefined;
};

export type ParamListTabs = {
  Inicio: undefined;
  Historial: undefined;
  Vender: undefined;
  Cierre: undefined;
  Configuracion: undefined;
};

type NombreIcono = ComponentProps<typeof MaterialIcons>['name'];

const ICONOS: Record<keyof ParamListTabs, { activo: NombreIcono; inactivo: NombreIcono }> = {
  Inicio: { activo: 'home', inactivo: 'home' },
  Historial: { activo: 'history', inactivo: 'history' },
  Vender: { activo: 'shopping-cart', inactivo: 'shopping-cart' },
  Cierre: { activo: 'lock-outline', inactivo: 'lock-outline' },
  Configuracion: { activo: 'more-horiz', inactivo: 'more-horiz' },
};

const ETIQUETAS: Record<keyof ParamListTabs, string> = {
  Inicio: 'Inicio',
  Historial: 'Historial',
  Vender: 'Ventas',
  Cierre: 'Cierre',
  Configuracion: 'Más',
};

const Tab = createBottomTabNavigator<ParamListTabs>();
const Stack = createNativeStackNavigator<ParamListRaiz>();

function HistorialTab() {
  return <HistorialScreen esPestania />;
}

function VentasTabButton({ onPress, accessibilityState }: BottomTabBarButtonProps) {
  const { colores } = useTema();
  const activo = accessibilityState?.selected === true;

  return (
    <View style={styles.ventasSlot}>
      <View
        style={[
          styles.ventasAura,
          {
            borderColor: activo ? colores.primario : colores.primarioSuave,
            backgroundColor: colores.superficie,
            shadowColor: colores.primario,
          },
        ]}
      >
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel="Ventas"
          accessibilityState={accessibilityState}
          style={({ pressed }) => [
            styles.ventasBoton,
            {
              borderColor: colores.superficie,
              shadowColor: colores.primario,
              transform: [{ scale: pressed ? 0.94 : activo ? 1.04 : 1 }],
              opacity: pressed ? 0.9 : 1,
            },
          ]}
        >
          <Gradiente colores={gradientes.cta} estilo={styles.ventasGradiente}>
            <MaterialIcons name="shopping-cart" size={27} color="#FFFFFF" />
          </Gradiente>
        </Pressable>
      </View>
    </View>
  );
}

function Tabs() {
  const { colores } = useTema();
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colores.primario,
        tabBarInactiveTintColor: colores.texto,
        tabBarLabelStyle: {
          fontSize: 10,
          fontFamily: fuentes.semibold,
          letterSpacing: 0.1,
          lineHeight: 13,
          marginTop: 2,
        },
        tabBarIconStyle: { marginTop: 2 },
        tabBarStyle: {
          height: 62 + insets.bottom,
          paddingTop: 7,
          paddingBottom: insets.bottom + 5,
          backgroundColor: colores.superficie,
          borderTopWidth: 1,
          borderTopColor: colores.borde,
          elevation: 0,
          shadowOpacity: 0,
        },
        sceneStyle: { backgroundColor: colores.fondo },
        tabBarIcon: ({ color, focused }) => (
          <MaterialIcons
            name={ICONOS[route.name][focused ? 'activo' : 'inactivo']}
            size={23}
            color={focused ? colores.primario : color}
          />
        ),
      })}
    >
      <Tab.Screen name="Inicio" component={HomeScreen} options={{ title: ETIQUETAS.Inicio }} />
      <Tab.Screen name="Historial" component={HistorialTab} options={{ title: ETIQUETAS.Historial }} />
      <Tab.Screen
        name="Vender"
        component={PosScreen}
        options={{
          title: ETIQUETAS.Vender,
          tabBarLabel: '',
          tabBarButton: (props) => <VentasTabButton {...props} />,
        }}
      />
      <Tab.Screen name="Cierre" component={CierreScreen} options={{ title: ETIQUETAS.Cierre }} />
      <Tab.Screen name="Configuracion" component={ConfigScreen} options={{ title: ETIQUETAS.Configuracion }} />
    </Tab.Navigator>
  );
}

export function NavegadorRaiz() {
  const { colores } = useTema();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colores.primarioOscuro },
      }}
    >
      <Stack.Screen name="Principal" component={Tabs} />
      <Stack.Screen name="Productos" component={ProductosScreen} />
      <Stack.Screen name="Historial" component={HistorialScreen} />
      <Stack.Screen name="HistorialCierres" component={HistorialCierresScreen} />
      <Stack.Screen name="Resumen" component={ResumenScreen} />
      <Stack.Screen name="Capital" component={CapitalScreen} />
      <Stack.Screen name="CapitalDetalle" component={CapitalDetalleScreen} />
      <Stack.Screen name="MovimientoCapital" component={MovimientoCapitalScreen} />
      <Stack.Screen name="Rentabilidad" component={RentabilidadScreen} />
      <Stack.Screen name="Compras" component={ComprasScreen} />
      <Stack.Screen name="ComprasNueva" component={ComprasNuevaScreen} />
      <Stack.Screen name="ComprasDetalle" component={ComprasDetalleScreen} />
      <Stack.Screen name="ComprasPago" component={ComprasPagoScreen} />
      <Stack.Screen name="ComprasHistorial" component={ComprasHistorialScreen} />
      <Stack.Screen name="ComprasProveedores" component={ComprasProveedoresScreen} />
      <Stack.Screen name="ComprasReportes" component={ComprasReportesScreen} />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  ventasSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    minWidth: 0,
  },
  ventasAura: {
    position: 'absolute',
    top: -32,
    width: 74,
    height: 74,
    borderRadius: radius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  ventasBoton: {
    width: 58,
    height: 58,
    borderRadius: radius.full,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.28,
    shadowRadius: 9,
    elevation: 8,
  },
  ventasGradiente: {
    width: '100%',
    height: '100%',
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

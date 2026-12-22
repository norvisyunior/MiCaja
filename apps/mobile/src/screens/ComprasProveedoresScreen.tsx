import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect, useNavigation, type NavigationProp } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  actualizarProveedor,
  crearProveedor,
  eliminarProveedor,
  listarProveedores,
} from '../db/repos/proveedores';
import type { Proveedor } from '../types';
import { useAvisos } from '../store/avisos';
import { useSesion } from '../store/sesion';
import { useTema } from '../store/tema';
import {
  Boton,
  Campo,
  ConfirmarModal,
  Encabezado,
  EstadoCarga,
  Hoja,
  ListaVacia,
  Pantalla,
  Superficie,
  Tarjeta,
} from '../components/UI';
import { estilosCompras, NotaCompras } from '../components/ComprasUI';
import { fuentes, radius, spacing, typography } from '../theme';
import {
  etiquetaReposicion,
  filtrarProveedores,
  formularioDesdeProveedor,
  formularioVacioProveedor,
  MAX_CONTACTO_PROVEEDOR,
  MAX_DIAS_REPOSICION,
  MAX_NOMBRE_PROVEEDOR,
  MAX_NOTAS_PROVEEDOR,
  MAX_PRODUCTOS_PROVEEDOR,
  MAX_TELEFONO_PROVEEDOR,
  mensajeErrorProveedor,
  validarProveedorFormulario,
  type CampoProveedor,
  type ProveedorFormulario,
} from '../utils/proveedores';
import type { ParamListRaiz } from '../navigation';

export default function ComprasProveedoresScreen() {
  const db = useSQLiteContext();
  const { colores } = useTema();
  const navigation = useNavigation<NavigationProp<ParamListRaiz>>();
  const usuario = useSesion((s) => s.usuario);
  const mostrarAviso = useAvisos((s) => s.mostrar);
  const esAdmin = usuario?.rol === 'admin';

  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [consulta, setConsulta] = useState('');
  const [cargando, setCargando] = useState(true);

  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [editando, setEditando] = useState<Proveedor | null>(null);
  const [formulario, setFormulario] = useState<ProveedorFormulario>(
    formularioVacioProveedor
  );
  const [guardando, setGuardando] = useState(false);

  const [eliminando, setEliminando] = useState<Proveedor | null>(null);
  const [borrando, setBorrando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setProveedores(await listarProveedores(db));
    } catch {
      mostrarAviso('Error', 'No se pudieron cargar los proveedores.');
    } finally {
      setCargando(false);
    }
  }, [db, mostrarAviso]);

  useFocusEffect(
    useCallback(() => {
      if (!esAdmin) {
        setCargando(false);
        return;
      }
      void cargar();
    }, [cargar, esAdmin])
  );

  const filtrados = useMemo(
    () => filtrarProveedores(proveedores, consulta),
    [proveedores, consulta]
  );
  const buscando = consulta.trim().length > 0;

  function cambiarCampo(campo: CampoProveedor, valor: string) {
    setFormulario((actual) => ({ ...actual, [campo]: valor }));
  }

  function abrirNuevo() {
    setEditando(null);
    setFormulario(formularioVacioProveedor());
    setHojaAbierta(true);
  }

  function abrirEdicion(proveedor: Proveedor) {
    setEditando(proveedor);
    setFormulario(formularioDesdeProveedor(proveedor));
    setHojaAbierta(true);
  }

  function cerrarHoja() {
    if (guardando) return;
    setHojaAbierta(false);
  }

  async function guardar() {
    const resultado = validarProveedorFormulario(formulario);
    if (!resultado.ok) {
      mostrarAviso(resultado.titulo, resultado.mensaje);
      return;
    }
    setGuardando(true);
    try {
      if (editando) {
        await actualizarProveedor(db, editando.id, resultado.datos);
      } else {
        await crearProveedor(db, resultado.datos);
      }
      setHojaAbierta(false);
      setEditando(null);
      await cargar();
    } catch (error) {
      const codigo = error instanceof Error ? error.message : '';
      const { titulo, mensaje } = mensajeErrorProveedor(codigo);
      mostrarAviso(titulo, mensaje);
      if (codigo === 'PROVEEDOR_NO_ENCONTRADO') {
        setHojaAbierta(false);
        setEditando(null);
        await cargar();
      }
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarEliminar() {
    const objetivo = eliminando;
    if (!objetivo || borrando) return;
    setBorrando(true);
    try {
      await eliminarProveedor(db, objetivo.id);
      setEliminando(null);
      await cargar();
    } catch (error) {
      const codigo = error instanceof Error ? error.message : '';
      const { titulo, mensaje } = mensajeErrorProveedor(codigo);
      mostrarAviso(titulo, mensaje);
      setEliminando(null);
      await cargar();
    } finally {
      setBorrando(false);
    }
  }

  if (!esAdmin) {
    return (
      <Pantalla>
        <Encabezado
          titulo="Proveedores"
          subtitulo="Gestiona tus proveedores"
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

  const resumenLista =
    proveedores.length === 0
      ? 'Sin proveedores guardados'
      : buscando
        ? `${filtrados.length} de ${proveedores.length} ${
            proveedores.length === 1 ? 'proveedor' : 'proveedores'
          }`
        : `${proveedores.length} ${proveedores.length === 1 ? 'proveedor' : 'proveedores'}`;

  return (
    <Pantalla>
      <Encabezado
        titulo="Proveedores"
        subtitulo="Contactos y reposición de mercancía"
        onAtras={() => navigation.goBack()}
      />
      <Superficie>
        {cargando ? (
          <EstadoCarga />
        ) : (
          <>
            <View style={styles.buscador}>
              <Campo
                valor={consulta}
                onChange={setConsulta}
                placeholder="Buscar proveedor, contacto, producto…"
                icono="search"
                autoCapitalize="none"
                autoCorrect={false}
                derecha={
                  consulta.length > 0 ? (
                    <Pressable
                      onPress={() => setConsulta('')}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Limpiar búsqueda"
                      style={({ pressed }) => [
                        styles.limpiar,
                        {
                          backgroundColor: colores.superficieSuave,
                          opacity: pressed ? 0.6 : 1,
                        },
                      ]}
                    >
                      <MaterialIcons name="close" size={15} color={colores.textoSuave} />
                    </Pressable>
                  ) : null
                }
              />
              <Text style={[styles.resumenTexto, { color: colores.textoSuave }]}>
                {resumenLista}
              </Text>
            </View>

            <ScrollView
              style={styles.lista}
              contentContainerStyle={[estilosCompras.contenido, styles.contenidoLista]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {proveedores.length === 0 ? (
                <Tarjeta>
                  <ListaVacia
                    emoji="🚚"
                    titulo="Sin proveedores"
                    subtitulo="Agrega tu primer proveedor para guardar su contacto, productos frecuentes y días de reposición."
                  />
                </Tarjeta>
              ) : filtrados.length === 0 ? (
                <Tarjeta>
                  <ListaVacia
                    emoji="🔎"
                    titulo="Sin resultados"
                    subtitulo={`Ningún proveedor coincide con "${consulta.trim()}". Prueba con otro nombre, contacto o producto.`}
                  />
                </Tarjeta>
              ) : (
                filtrados.map((proveedor) => {
                  const detalleContacto = [proveedor.contacto, proveedor.telefono]
                    .filter((dato): dato is string => !!dato)
                    .join(' · ');
                  return (
                    <Tarjeta key={proveedor.id} estilo={styles.tarjetaProveedor}>
                      <View style={styles.cabecera}>
                        <View
                          style={[
                            styles.iconoProveedor,
                            { backgroundColor: colores.infoSuave },
                          ]}
                        >
                          <MaterialIcons
                            name="local-shipping"
                            size={21}
                            color={colores.info}
                          />
                        </View>
                        <View style={styles.cabeceraTexto}>
                          <Text
                            style={[styles.nombre, { color: colores.texto }]}
                            numberOfLines={2}
                          >
                            {proveedor.nombre}
                          </Text>
                          <Text
                            style={[styles.contacto, { color: colores.textoSuave }]}
                            numberOfLines={1}
                          >
                            {detalleContacto || 'Sin contacto ni teléfono'}
                          </Text>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.detalles,
                          {
                            backgroundColor: colores.superficieSuave,
                            borderColor: colores.borde,
                          },
                        ]}
                      >
                        <View style={styles.detalleFila}>
                          <MaterialIcons
                            name="inventory-2"
                            size={15}
                            color={colores.primario}
                          />
                          <Text
                            style={[
                              styles.detalleTexto,
                              {
                                color: proveedor.productosFrecuentes
                                  ? colores.texto
                                  : colores.textoSuave,
                              },
                            ]}
                          >
                            {proveedor.productosFrecuentes ??
                              'Sin productos frecuentes registrados'}
                          </Text>
                        </View>
                        <View style={styles.detalleFila}>
                          <MaterialIcons
                            name="event-repeat"
                            size={15}
                            color={colores.primario}
                          />
                          <Text
                            style={[
                              styles.detalleTexto,
                              {
                                color:
                                  proveedor.diasReposicion !== null
                                    ? colores.texto
                                    : colores.textoSuave,
                              },
                            ]}
                          >
                            {etiquetaReposicion(proveedor.diasReposicion)}
                          </Text>
                        </View>
                        {proveedor.notas ? (
                          <View style={styles.detalleFila}>
                            <MaterialIcons
                              name="sticky-note-2"
                              size={15}
                              color={colores.primario}
                            />
                            <Text
                              style={[styles.detalleTexto, { color: colores.texto }]}
                            >
                              {proveedor.notas}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.acciones}>
                        <Boton
                          titulo="Editar"
                          icono="edit"
                          variante="secundario"
                          tamanio="sm"
                          estilo={{ flex: 1 }}
                          onPress={() => abrirEdicion(proveedor)}
                        />
                        <Boton
                          titulo="Eliminar"
                          icono="delete-outline"
                          variante="peligro"
                          tamanio="sm"
                          estilo={{ flex: 1 }}
                          onPress={() => setEliminando(proveedor)}
                        />
                      </View>
                    </Tarjeta>
                  );
                })
              )}
            </ScrollView>

            <View
              style={[
                styles.barraInferior,
                { backgroundColor: colores.superficie, borderTopColor: colores.borde },
              ]}
            >
              <Boton
                titulo="Agregar proveedor"
                icono="add"
                tamanio="lg"
                onPress={abrirNuevo}
              />
            </View>
          </>
        )}
      </Superficie>

      <Hoja
        visible={hojaAbierta}
        onCerrar={cerrarHoja}
        titulo={editando ? 'Editar proveedor' : 'Nuevo proveedor'}
        subtitulo={
          editando
            ? 'Actualiza los datos de contacto y reposición.'
            : 'Guarda los datos para futuras compras de mercancía.'
        }
        pie={
          <Boton
            titulo={editando ? 'Guardar cambios' : 'Agregar proveedor'}
            icono={editando ? 'check' : 'add'}
            tamanio="lg"
            cargando={guardando}
            onPress={() => void guardar()}
          />
        }
      >
        <Campo
          etiqueta="Nombre"
          valor={formulario.nombre}
          onChange={(texto) => cambiarCampo('nombre', texto)}
          placeholder="Ej.: Distribuidora La Estrella"
          icono="store"
          maxLength={MAX_NOMBRE_PROVEEDOR}
          editable={!guardando}
          autoFocus
        />
        <Campo
          etiqueta="Contacto (opcional)"
          valor={formulario.contacto}
          onChange={(texto) => cambiarCampo('contacto', texto)}
          placeholder="Nombre de la persona de contacto"
          icono="person-outline"
          maxLength={MAX_CONTACTO_PROVEEDOR}
          editable={!guardando}
        />
        <Campo
          etiqueta="Teléfono (opcional)"
          valor={formulario.telefono}
          onChange={(texto) => cambiarCampo('telefono', texto)}
          placeholder="Ej.: 55512345"
          icono="phone"
          teclado="phone-pad"
          maxLength={MAX_TELEFONO_PROVEEDOR}
          editable={!guardando}
        />
        <Campo
          etiqueta="Productos frecuentes (opcional)"
          valor={formulario.productosFrecuentes}
          onChange={(texto) => cambiarCampo('productosFrecuentes', texto)}
          placeholder="Ej.: Refrescos, azúcar, café"
          icono="inventory-2"
          multiline
          maxLength={MAX_PRODUCTOS_PROVEEDOR}
          editable={!guardando}
        />
        <Campo
          etiqueta={`Días de reposición (1 a ${MAX_DIAS_REPOSICION})`}
          valor={formulario.diasReposicion}
          onChange={(texto) =>
            cambiarCampo('diasReposicion', texto.replace(/\D/g, '').slice(0, 3))
          }
          placeholder="Ej.: 7"
          icono="event-repeat"
          teclado="numeric"
          sufijo="días"
          maxLength={3}
          editable={!guardando}
        />
        <Campo
          etiqueta="Notas (opcional)"
          valor={formulario.notas}
          onChange={(texto) => cambiarCampo('notas', texto)}
          placeholder="Horarios de entrega, condiciones de pago…"
          icono="sticky-note-2"
          multiline
          maxLength={MAX_NOTAS_PROVEEDOR}
          editable={!guardando}
        />
        <NotaCompras texto="Los proveedores se guardan en este dispositivo y se incluyen en tus respaldos." />
      </Hoja>

      <ConfirmarModal
        visible={eliminando !== null}
        onCerrar={() => {
          if (!borrando) setEliminando(null);
        }}
        onConfirmar={() => void confirmarEliminar()}
        titulo="Eliminar proveedor"
        mensaje={
          eliminando
            ? `¿Eliminar a "${eliminando.nombre}" de tu lista de proveedores?`
            : ''
        }
        textoConfirmar="Eliminar"
        peligro
      />
    </Pantalla>
  );
}

const styles = StyleSheet.create({
  buscador: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    gap: 6,
  },
  limpiar: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumenTexto: {
    fontSize: typography.micro,
    fontFamily: fuentes.medium,
  },
  lista: { flex: 1 },
  contenidoLista: { paddingTop: spacing.sm, paddingBottom: 112 },
  tarjetaProveedor: { gap: spacing.sm },
  cabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  iconoProveedor: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cabeceraTexto: { flex: 1, minWidth: 0 },
  nombre: {
    fontSize: typography.cuerpo,
    fontFamily: fuentes.semibold,
    letterSpacing: -0.1,
  },
  contacto: {
    fontSize: 11.5,
    fontFamily: fuentes.regular,
    marginTop: 2,
  },
  detalles: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: 6,
  },
  detalleFila: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  detalleTexto: {
    flex: 1,
    fontSize: 12,
    fontFamily: fuentes.regular,
    lineHeight: 17,
  },
  acciones: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  barraInferior: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

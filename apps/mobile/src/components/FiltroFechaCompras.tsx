import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Boton, Campo, Segmentado } from './UI';
import { useTema } from '../store/tema';
import { spacing } from '../theme';
import { claveDiaLocal } from '../utils/fechas';
import {
  FILTROS_FECHA,
  filtrarPorRangoFecha,
  formatearFechaInput,
  rangoFiltroFecha,
  validarFechaFiltro,
  validarRangoFiltro,
  type FiltroFecha,
  type RangoFecha,
} from '../utils/filtroFecha';

export type AvisoFecha = (titulo: string, mensaje: string) => void;

export interface ControlFiltroFechaCompras {
  filtro: FiltroFecha;
  setFiltro: (filtro: FiltroFecha) => void;
  fechaTexto: string;
  setFechaTexto: (texto: string) => void;
  fechaAplicada: string;
  rangoDesdeTexto: string;
  setRangoDesdeTexto: (texto: string) => void;
  rangoHastaTexto: string;
  setRangoHastaTexto: (texto: string) => void;
  rangoDesdeAplicado: string;
  rangoHastaAplicado: string;
  rango: RangoFecha | null;
  aplicarFecha: () => void;
  aplicarRango: () => void;
}

/** Estado y validaciones compartidas por los filtros de Historial y Reportes. */
export function useFiltroFechaCompras(
  mostrarAviso: AvisoFecha
): ControlFiltroFechaCompras {
  const [filtro, setFiltro] = useState<FiltroFecha>('todas');
  const [fechaTexto, setFechaTexto] = useState(() => claveDiaLocal());
  const [fechaAplicada, setFechaAplicada] = useState(() => claveDiaLocal());
  const [rangoDesdeTexto, setRangoDesdeTexto] = useState(() => claveDiaLocal());
  const [rangoHastaTexto, setRangoHastaTexto] = useState(() => claveDiaLocal());
  const [rangoDesdeAplicado, setRangoDesdeAplicado] = useState(() => claveDiaLocal());
  const [rangoHastaAplicado, setRangoHastaAplicado] = useState(() => claveDiaLocal());

  const rango = useMemo(
    () =>
      rangoFiltroFecha(filtro, {
        fecha: fechaAplicada,
        desde: rangoDesdeAplicado,
        hasta: rangoHastaAplicado,
      }),
    [filtro, fechaAplicada, rangoDesdeAplicado, rangoHastaAplicado]
  );

  function aplicarFecha() {
    const resultado = validarFechaFiltro(fechaTexto);
    if (!resultado.ok) {
      mostrarAviso('Fecha inválida', resultado.mensaje);
      return;
    }
    setFechaTexto(resultado.dia);
    setFechaAplicada(resultado.dia);
  }

  function aplicarRango() {
    const resultado = validarRangoFiltro(rangoDesdeTexto, rangoHastaTexto);
    if (!resultado.ok) {
      mostrarAviso('Rango inválido', resultado.mensaje);
      return;
    }
    setRangoDesdeTexto(resultado.desde);
    setRangoHastaTexto(resultado.hasta);
    setRangoDesdeAplicado(resultado.desde);
    setRangoHastaAplicado(resultado.hasta);
  }

  return {
    filtro,
    setFiltro,
    fechaTexto,
    setFechaTexto,
    fechaAplicada,
    rangoDesdeTexto,
    setRangoDesdeTexto,
    rangoHastaTexto,
    setRangoHastaTexto,
    rangoDesdeAplicado,
    rangoHastaAplicado,
    rango,
    aplicarFecha,
    aplicarRango,
  };
}

/** Selector de período con fecha específica o rango inclusivo. */
export function FiltroFechaCompras({
  control,
}: {
  control: ControlFiltroFechaCompras;
}) {
  const { colores } = useTema();
  return (
    <View style={styles.filtros}>
      <Segmentado
        opciones={FILTROS_FECHA}
        valor={control.filtro}
        onCambio={control.setFiltro}
      />
      {control.filtro === 'fecha' ? (
        <View style={{ marginTop: spacing.sm }}>
          <Campo
            etiqueta="Fecha específica"
            valor={control.fechaTexto}
            onChange={(texto) => control.setFechaTexto(formatearFechaInput(texto))}
            placeholder="AAAA-MM-DD"
            icono="event"
            teclado="numeric"
            maxLength={10}
            onSubmitEditing={control.aplicarFecha}
            returnKeyType="done"
          />
          <Boton
            titulo="Aplicar fecha"
            icono="check"
            variante="secundario"
            tamanio="sm"
            onPress={control.aplicarFecha}
            estilo={{ marginTop: spacing.xs }}
          />
        </View>
      ) : null}
      {control.filtro === 'rango' ? (
        <View style={{ marginTop: spacing.sm }}>
          <Campo
            etiqueta="Desde"
            valor={control.rangoDesdeTexto}
            onChange={(texto) => control.setRangoDesdeTexto(formatearFechaInput(texto))}
            placeholder="AAAA-MM-DD"
            icono="event"
            teclado="numeric"
            maxLength={10}
            returnKeyType="next"
          />
          <Campo
            etiqueta="Hasta (incluida)"
            valor={control.rangoHastaTexto}
            onChange={(texto) => control.setRangoHastaTexto(formatearFechaInput(texto))}
            placeholder="AAAA-MM-DD"
            icono="event"
            teclado="numeric"
            maxLength={10}
            onSubmitEditing={control.aplicarRango}
            returnKeyType="done"
          />
          <Boton
            titulo="Aplicar rango"
            icono="check"
            variante="secundario"
            tamanio="sm"
            onPress={control.aplicarRango}
            estilo={{ marginTop: spacing.xs }}
          />
          <View style={{ height: 1, backgroundColor: colores.borde, marginTop: spacing.xs }} />
        </View>
      ) : null}
    </View>
  );
}

/** Filtra una lista por el rango activo del control. */
export function filtrarComprasPorFiltro<T extends { fecha: string }>(
  items: readonly T[],
  control: Pick<ControlFiltroFechaCompras, 'rango'>
): T[] {
  return filtrarPorRangoFecha(items, control.rango);
}

const styles = StyleSheet.create({
  filtros: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
});

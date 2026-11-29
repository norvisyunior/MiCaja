import { useEffect, useId, useMemo, useState } from 'react';
import {
  api,
  apiMantenimiento,
  type FiltrosMantenimiento,
  type TablaMantenimiento,
} from '../api/client';
import { AlmacenamientoCard } from '../components/AlmacenamientoCard';
import { useToast } from '../components/Toast';
import {
  Aviso,
  Boton,
  Campo,
  Cargando,
  EncabezadoPagina,
  Insignia,
  Modal,
} from '../components/UI';
import { useCargar } from '../hooks/useCargar';
import { fechaEnDias, fechaHora } from '../lib/format';
import { mensajeError } from '../lib/errores';

const TABLAS: TablaMantenimiento[] = ['auditoria', 'sync_operations', 'licencias_eventos'];

const ETIQUETAS: Record<TablaMantenimiento, { titulo: string; descripcion: string }> = {
  auditoria: {
    titulo: 'Auditoría',
    descripcion: 'Registro de acciones del panel y del backend.',
  },
  sync_operations: {
    titulo: 'Sincronización',
    descripcion: 'Log de operaciones enviadas por las terminales.',
  },
  licencias_eventos: {
    titulo: 'Eventos de licencia',
    descripcion: 'Activaciones, renovaciones y cambios de estado.',
  },
};

function isoDesdeDia(valor: string): string | null {
  if (!valor) return null;
  const fecha = new Date(`${valor}T00:00:00.000Z`);
  return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString();
}

function descargar(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}

export function MantenimientoPage() {
  const { mostrarToast } = useToast();
  const idConfirmacion = useId();

  const { datos, error, cargando, recargar } = useCargar(
    async () => {
      const mantenimiento = await apiMantenimiento.tablas();
      return {
        tablas: mantenimiento.tablas,
        resumen: mantenimiento.resumen,
        empresas: (await api.empresas({ limit: 200 })).items,
      };
    },
    []
  );

  const [tabla, setTabla] = useState<TablaMantenimiento>('auditoria');
  const [hasta, setHasta] = useState(fechaEnDias(-30));
  const [empresaId, setEmpresaId] = useState('');
  const [estado, setEstado] = useState<'aplicada' | 'rechazada' | ''>('');

  const [vista, setVista] = useState<{ filas: number; bytes: number } | null>(null);
  const [exportToken, setExportToken] = useState<string | null>(null);
  const [confirmacion, setConfirmacion] = useState('');
  const [modalAbierto, setModalAbierto] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [errorAccion, setErrorAccion] = useState<unknown>(null);

  const filtros = useMemo<FiltrosMantenimiento | null>(() => {
    const iso = isoDesdeDia(hasta);
    if (!iso) return null;
    return {
      tabla,
      hasta: iso,
      ...(empresaId ? { empresaId } : {}),
      ...(tabla === 'sync_operations' && estado ? { estado } : {}),
    };
  }, [tabla, hasta, empresaId, estado]);

  useEffect(() => {
    setVista(null);
    setExportToken(null);
    setConfirmacion('');
    setErrorAccion(null);
  }, [tabla, hasta, empresaId, estado]);

  async function verVista() {
    if (!filtros) return;
    setProcesando(true);
    setErrorAccion(null);
    try {
      const resultado = await apiMantenimiento.vistaPrevia(filtros);
      setVista({ filas: resultado.filas, bytes: resultado.bytes });
    } catch (fallo) {
      setErrorAccion(fallo);
    } finally {
      setProcesando(false);
    }
  }

  async function exportar() {
    if (!filtros) return;
    setProcesando(true);
    setErrorAccion(null);
    try {
      const resultado = await apiMantenimiento.exportar(filtros);
      descargar(
        resultado.blob,
        `${tabla}-${hasta}.jsonl.gz`
      );
      setExportToken(resultado.exportToken);
      setVista((actual) => actual ?? { filas: 0, bytes: 0 });
      await recargar();
      mostrarToast('Exportación descargada. Guárdala antes de limpiar; vence en 24 horas.');
    } catch (fallo) {
      setErrorAccion(fallo);
    } finally {
      setProcesando(false);
    }
  }

  async function limpiar() {
    if (!filtros || !exportToken) return;
    setProcesando(true);
    setErrorAccion(null);
    try {
      const resultado = await apiMantenimiento.limpiar({
        ...filtros,
        exportToken,
        confirmacion,
      });
      mostrarToast(
        `Limpieza completada: ${resultado.eliminadas} filas eliminadas de ${ETIQUETAS[tabla].titulo}.`
      );
      setModalAbierto(false);
      setVista(null);
      setExportToken(null);
      setConfirmacion('');
      await recargar();
    } catch (fallo) {
      setErrorAccion(fallo);
    } finally {
      setProcesando(false);
    }
  }

  if (cargando && !datos) return <Cargando etiqueta="Cargando mantenimiento…" />;
  if (error && !datos) {
    return (
      <div className="pila">
        <Aviso>{mensajeError(error)}</Aviso>
        <Boton variante="secundario" icono="refrescar" onClick={() => void recargar()}>
          Reintentar
        </Boton>
      </div>
    );
  }
  if (!datos) return null;

  const coincide = confirmacion === tabla;
  const puedeAbrir = Boolean(vista && exportToken);
  const puedeConfirmar = Boolean(puedeAbrir && coincide);

  return (
    <div className="pila">
      <EncabezadoPagina
        titulo="Mantenimiento"
        descripcion="Exporta y limpia solo tablas de historial. Los datos del negocio nunca se tocan."
        acciones={
          <Boton variante="secundario" icono="refrescar" onClick={() => void recargar()}>
            Actualizar
          </Boton>
        }
      />

      <Aviso tono="info">
        Ventas, productos, usuarios, terminales, licencias, caja e inventario no se eliminan
        desde esta pantalla. Solo se pueden limpiar auditoría, sincronización y eventos de licencia.
      </Aviso>

      <section className="panel panel--plano">
        <div className="panel__cabecera">
          <div>
            <h2>Espacio usado</h2>
            <p>Tamaño total de la base de datos frente al límite del plan gratuito.</p>
          </div>
        </div>
        <AlmacenamientoCard datos={datos.resumen} />
      </section>

      <section className="panel panel--plano">
        <table className="tabla">
          <thead>
            <tr>
              <th>Tabla</th>
              <th>Filas</th>
              <th>Elegibles</th>
              <th>Tamaño</th>
              <th>Más antigua</th>
              <th aria-label="Acciones" />
            </tr>
          </thead>
          <tbody>
            {datos.tablas.map((fila) => (
              <tr key={fila.tabla}>
                <td>
                  <span className="celda-principal">{ETIQUETAS[fila.tabla].titulo}</span>
                  <span className="celda-secundaria">{fila.tabla}</span>
                </td>
                <td>{fila.filas}</td>
                <td>{fila.elegibles}</td>
                <td>{fila.tamano}</td>
                <td className="celda-fecha">
                  {fila.antigua ? fechaHora(fila.antigua) : '—'}
                </td>
                <td className="acciones-fila">
                  <div className="acciones-grupo">
                    <Insignia tono={fila.tabla === tabla ? 'info' : 'neutral'} punto={false}>
                      {fila.tabla === tabla ? 'Seleccionada' : 'Disponible'}
                    </Insignia>
                    <Boton
                      variante="fantasma"
                      compacto
                      onClick={() => {
                        setTabla(fila.tabla);
                        setEstado('');
                      }}
                    >
                      Seleccionar
                    </Boton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <div className="panel__cabecera">
          <div>
            <h2>Limpiar historial</h2>
            <p>{ETIQUETAS[tabla].descripcion}</p>
          </div>
        </div>

        {errorAccion ? <Aviso>{mensajeError(errorAccion)}</Aviso> : null}

        <div className="formulario formulario--rejilla">
          <Campo etiqueta="Tabla" htmlFor="mantenimiento-tabla" requerido>
            <select
              id="mantenimiento-tabla"
              value={tabla}
              onChange={(evento) => {
                setTabla(evento.target.value as TablaMantenimiento);
                setEstado('');
              }}
            >
              {TABLAS.map((nombre) => (
                <option key={nombre} value={nombre}>
                  {ETIQUETAS[nombre].titulo}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Borrar antes del" htmlFor="mantenimiento-hasta" requerido>
            <input
              id="mantenimiento-hasta"
              type="date"
              value={hasta}
              onChange={(evento) => setHasta(evento.target.value)}
            />
          </Campo>
          <Campo etiqueta="Negocio" htmlFor="mantenimiento-empresa">
            <select
              id="mantenimiento-empresa"
              value={empresaId}
              onChange={(evento) => setEmpresaId(evento.target.value)}
            >
              <option value="">Todos</option>
              {datos.empresas.map((empresa) => (
                <option key={empresa.id} value={empresa.id}>
                  {empresa.nombre}
                </option>
              ))}
            </select>
          </Campo>
          {tabla === 'sync_operations' ? (
            <Campo etiqueta="Estado" htmlFor="mantenimiento-estado">
              <select
                id="mantenimiento-estado"
                value={estado}
                onChange={(evento) =>
                  setEstado(evento.target.value as 'aplicada' | 'rechazada' | '')
                }
              >
                <option value="">Aplicadas y rechazadas</option>
                <option value="aplicada">Aplicadas</option>
                <option value="rechazada">Rechazadas</option>
              </select>
            </Campo>
          ) : null}
        </div>

        <div className="acciones-panel">
          <Boton
            variante="secundario"
            icono="refrescar"
            cargando={procesando}
            disabled={!filtros}
            onClick={() => void verVista()}
          >
            Vista previa
          </Boton>
          <Boton
            variante="secundario"
            icono="copiar"
            cargando={procesando}
            disabled={!filtros}
            onClick={() => void exportar()}
          >
            Exportar NDJSON.gz
          </Boton>
          <Boton
            variante="peligro"
            icono="papelera"
            disabled={!puedeAbrir || procesando}
            onClick={() => setModalAbierto(true)}
          >
            Limpiar definitivamente
          </Boton>
        </div>

        {vista ? (
          <p className="nota-panel">
            Se eliminarán <strong>{vista.filas}</strong> filas y se liberarán aproximadamente{' '}
            <strong>{(vista.bytes / 1024 / 1024).toFixed(2)} MB</strong>. El botón de limpieza se
            activa solo después de exportar.
          </p>
        ) : (
          <p className="nota-panel">
            Primero calcula la vista previa y descarga la exportación. El enlace de exportación
            vence en 24 horas.
          </p>
        )}
      </section>

      <Modal
        abierto={modalAbierto}
        titulo={`Limpiar ${ETIQUETAS[tabla].titulo}`}
        descripcion="Esta acción no se puede deshacer."
        onCerrar={() => setModalAbierto(false)}
        pie={
          <>
            <Boton
              variante="fantasma"
              onClick={() => setModalAbierto(false)}
              disabled={procesando}
            >
              Cancelar
            </Boton>
            <Boton
              variante="peligro"
              icono="papelera"
              cargando={procesando}
              disabled={!puedeConfirmar || procesando}
              onClick={() => void limpiar()}
            >
              Eliminar definitivamente
            </Boton>
          </>
        }
      >
        {errorAccion ? <Aviso>{mensajeError(errorAccion)}</Aviso> : null}
        <p className="texto-confirmacion">
          Se borrarán <strong>{vista?.filas ?? 0}</strong> filas de <strong>{tabla}</strong>.
          Los datos de negocio no se modifican.
        </p>
        <Campo
          etiqueta={`Escribe «${tabla}» para confirmar`}
          htmlFor={idConfirmacion}
          requerido
        >
          <input
            id={idConfirmacion}
            value={confirmacion}
            onChange={(evento) => setConfirmacion(evento.target.value)}
            autoComplete="off"
            autoFocus
          />
        </Campo>
      </Modal>
    </div>
  );
}

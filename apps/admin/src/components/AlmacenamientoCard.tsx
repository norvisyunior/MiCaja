import type { Almacenamiento } from '../api/types';
import { fechaHoraCorta } from '../lib/format';

export function AlmacenamientoCard({ datos }: { datos: Almacenamiento }) {
  const tono = datos.usadoPct >= 90 ? 'peligro' : datos.usadoPct >= 70 ? 'aviso' : 'ok';
  const ancho = Math.max(1, Math.min(100, datos.usadoPct));

  return (
    <div className="almacenamiento">
      <div className="almacenamiento__cabecera">
        <div>
          <span className="almacenamiento__etiqueta">Base de datos</span>
          <strong className="almacenamiento__valor">
            {datos.legible} <span>de {datos.limiteLegible}</span>
          </strong>
        </div>
        <span className={`almacenamiento__porcentaje almacenamiento__porcentaje--${tono}`}>
          {datos.usadoPct.toFixed(1)}%
        </span>
      </div>
      <div
        className="almacenamiento__barra"
        role="progressbar"
        aria-valuenow={Math.round(datos.usadoPct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Espacio usado de la base de datos"
      >
        <div
          className={`almacenamiento__relleno almacenamiento__relleno--${tono}`}
          style={{ width: `${ancho}%` }}
        />
      </div>
      <div className="almacenamiento__pie">
        <span>{datos.libreLegible} libres</span>
        <span>Actualizado {fechaHoraCorta(datos.actualizadoEn)}</span>
      </div>
    </div>
  );
}

import type { PoolClient } from 'pg';
import { env } from '../config';

export interface EstadoAlmacenamiento {
  bytes: number;
  legible: string;
  limite_bytes: number;
  limite_legible: string;
  libre_bytes: number;
  libre_legible: string;
  usado_pct: number;
  actualizado_en: string;
}

export async function estadoAlmacenamiento(
  client: PoolClient
): Promise<EstadoAlmacenamiento> {
  const limiteBytes = env.DB_LIMIT_GB * 1024 ** 3;
  const respuesta = await client.query<{
    bytes: string;
    legible: string;
    limite_legible: string;
    libre_legible: string;
  }>(
    `select pg_database_size(current_database())::text as bytes,
            pg_size_pretty(pg_database_size(current_database())) as legible,
            pg_size_pretty($1::bigint) as limite_legible,
            pg_size_pretty(greatest(0, $1::bigint - pg_database_size(current_database()))) as libre_legible`,
    [limiteBytes]
  );

  const fila = respuesta.rows[0];
  const bytes = Number(fila.bytes);

  return {
    bytes,
    legible: fila.legible,
    limite_bytes: limiteBytes,
    limite_legible: fila.limite_legible,
    libre_bytes: Math.max(0, limiteBytes - bytes),
    libre_legible: fila.libre_legible,
    usado_pct: Math.round((bytes / limiteBytes) * 1000) / 10,
    actualizado_en: new Date().toISOString(),
  };
}

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { registroPublicoSchema } from '@micaja/shared';
import { withAdmin } from '../db';
import { env } from '../config';
import { ApiError } from '../middleware/errors';
import { asyncHandler } from '../middleware/async-handler';
import { signDeviceToken } from '../middleware/auth';
import { registrarAuditoria } from '../services/auditoria';
import {
  construirPayloadLicencia,
  featuresPruebaGratis,
  firmarLicencia,
  PRUEBA_GRATIS_DIAS,
  PRUEBA_GRATIS_GRACE_DIAS,
  vencimientoPruebaGratis,
} from '../services/licencias';

interface PlanRow {
  id: string;
  codigo: string;
  features: string[];
}

interface LicenciaRow {
  id: string;
  estado: string;
  vence_en: Date;
  grace_dias: number;
  features: string[];
}

interface DispositivoRow {
  id: string;
  nombre: string;
  plataforma: string;
}

const limitadorRegistro = rateLimit({
  windowMs: 60 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
});

export const registroRouter = Router();

registroRouter.post(
  '/registro',
  limitadorRegistro,
  asyncHandler(async (req, res) => {
    const data = registroPublicoSchema.parse(req.body);

    // El autoservicio público solo entrega el plan básico (3 dispositivos).
    // Los planes superiores los asigna el panel de administración.
    if (data.planCodigo !== 'basico') {
      throw new ApiError(
        403,
        'PLAN_NO_DISPONIBLE',
        'El registro público solo admite el plan basico. Los demás planes se asignan por el panel.'
      );
    }

    const creado = await withAdmin(async (client) => {
      const plan = await client.query<PlanRow>(
        `select id, codigo, features from planes where codigo = 'basico' and activo`
      );
      const planRow = plan.rows[0];
      if (!planRow) {
        throw new ApiError(400, 'PLAN_INVALIDO', 'No existe el plan basico');
      }

      const venceEn = vencimientoPruebaGratis();
      const features = featuresPruebaGratis();

      const empresa = await client.query<{ id: string; nombre: string }>(
        `insert into empresas
           (nombre, propietario, email, telefono, estado, plan_id)
         values ($1, $2, $3, $4, 'activa', $5)
         returning id, nombre`,
        [
          data.nombre,
          data.propietario,
          data.email ?? null,
          data.telefono ?? null,
          planRow.id,
        ]
      );
      const empresaId = empresa.rows[0].id;

      // Todo negocio nuevo nace con una prueba gratis de 7 días, con todas las
      // funciones y sin días de gracia. Al vencer pasa a modo consulta hasta
      // que el administrador active una licencia paga desde el panel.
      const licencia = await client.query<LicenciaRow>(
        `insert into licencias
           (empresa_id, plan_id, estado, activada_en, vence_en, grace_dias, features)
         values ($1, $2, 'activa', now(), $3, $4, $5)
         returning id, estado, vence_en, grace_dias, features`,
        [
          empresaId,
          planRow.id,
          venceEn,
          PRUEBA_GRATIS_GRACE_DIAS,
          JSON.stringify(features),
        ]
      );
      const licenciaRow = licencia.rows[0];

      // La licencia firmada se entrega desde el propio registro y queda
      // guardada en el dispositivo para próximos pull/sincronizaciones.
      const licenciaToken = firmarLicencia(
        construirPayloadLicencia({
          licenseId: licenciaRow.id,
          empresaId,
          plan: planRow.codigo,
          features,
          venceEn,
          graceDias: PRUEBA_GRATIS_GRACE_DIAS,
        })
      );

      // La instalación queda vinculada al negocio con la licencia de prueba ya
      // activa; el código de activación no es necesario para este dispositivo.
      const dispositivo = await client.query<DispositivoRow>(
        `insert into dispositivos
           (empresa_id, nombre, plataforma, app_version, fingerprint, estado, rol,
            licencia_firmada, licencia_emitida_en, last_seen_at)
         values ($1, $2, $3, $4, $5, 'activo', 'propietario', $6, now(), now())
         on conflict (empresa_id, fingerprint) do update set
           nombre = excluded.nombre,
           plataforma = excluded.plataforma,
           app_version = excluded.app_version,
           estado = 'activo',
           rol = 'propietario',
           licencia_firmada = excluded.licencia_firmada,
           licencia_emitida_en = excluded.licencia_emitida_en,
           last_seen_at = now(),
           updated_at = now()
         returning id, nombre, plataforma`,
        [
          empresaId,
          data.nombreDispositivo,
          data.plataforma,
          data.appVersion,
          data.fingerprint,
          licenciaToken,
        ]
      );
      const dispositivoRow = dispositivo.rows[0];

      await client.query(
        `insert into licencias_eventos (licencia_id, empresa_id, tipo, payload)
         values ($1, $2, 'creada', $3), ($1, $2, 'activada', $4)`,
        [
          licenciaRow.id,
          empresaId,
          JSON.stringify({
            plan: planRow.codigo,
            venceEn: venceEn.toISOString(),
            graceDias: PRUEBA_GRATIS_GRACE_DIAS,
            origen: 'registro',
            pruebaGratis: true,
            diasPrueba: PRUEBA_GRATIS_DIAS,
          }),
          JSON.stringify({
            plan: planRow.codigo,
            venceEn: venceEn.toISOString(),
            via: 'registro',
            pruebaGratis: true,
          }),
        ]
      );

      await registrarAuditoria(client, {
        empresaId,
        actorTipo: 'publico',
        accion: 'empresa.registrada',
        entidad: 'empresas',
        entidadId: empresaId,
        payload: {
          nombre: data.nombre,
          plan: planRow.codigo,
          dispositivoId: dispositivoRow.id,
          pruebaGratis: true,
          diasPrueba: PRUEBA_GRATIS_DIAS,
          venceEn: venceEn.toISOString(),
        },
        ip: req.ip,
      });

      return {
        empresa: empresa.rows[0],
        licencia: licenciaRow,
        licenciaToken,
        venceEn: venceEn.toISOString(),
        features,
        token: signDeviceToken({
          deviceId: dispositivoRow.id,
          empresaId,
          licenseId: licenciaRow.id,
        }),
        dispositivo: dispositivoRow,
        estadoLicencia: 'activa',
      };
    });

    res.status(201).json(creado);
  })
);

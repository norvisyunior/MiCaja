import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { registroPublicoSchema } from '@micaja/shared';
import { withAdmin } from '../db';
import { env } from '../config';
import { ApiError } from '../middleware/errors';
import { asyncHandler } from '../middleware/async-handler';
import { signDeviceToken } from '../middleware/auth';
import { registrarAuditoria } from '../services/auditoria';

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

      const venceEn = new Date(Date.now() + env.REGISTRO_VIGENCIA_DIAS * 86_400_000);

      const empresa = await client.query<{ id: string; nombre: string }>(
        `insert into empresas
           (nombre, propietario, email, telefono, estado, plan_id)
         values ($1, $2, $3, $4, 'pendiente', $5)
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

      // El negocio nace pendiente y sin código público: activarlo es una
      // decisión del administrador desde el panel.
      const licencia = await client.query<LicenciaRow>(
        `insert into licencias
           (empresa_id, plan_id, estado, vence_en, grace_dias, features)
         values ($1, $2, 'pendiente', $3, $4, $5)
         returning id, estado, vence_en, grace_dias`,
        [empresaId, planRow.id, venceEn, 7, JSON.stringify(planRow.features)]
      );
      const licenciaRow = licencia.rows[0];

      // La instalación queda vinculada al negocio pendiente para que, cuando
      // el administrador active la licencia, el próximo pull entregue el
      // token firmado sin necesidad de canjear un código.
      const dispositivo = await client.query<DispositivoRow>(
        `insert into dispositivos
           (empresa_id, nombre, plataforma, app_version, fingerprint, estado, rol,
            last_seen_at)
         values ($1, $2, $3, $4, $5, 'activo', 'propietario', now())
         on conflict (empresa_id, fingerprint) do update set
           nombre = excluded.nombre,
           plataforma = excluded.plataforma,
           app_version = excluded.app_version,
           estado = 'activo',
           rol = 'propietario',
           licencia_firmada = null,
           licencia_emitida_en = null,
           last_seen_at = now(),
           updated_at = now()
         returning id, nombre, plataforma`,
        [
          empresaId,
          data.nombreDispositivo,
          data.plataforma,
          data.appVersion,
          data.fingerprint,
        ]
      );
      const dispositivoRow = dispositivo.rows[0];

      await client.query(
        `insert into licencias_eventos (licencia_id, empresa_id, tipo, payload)
         values ($1, $2, 'creada', $3)`,
        [
          licenciaRow.id,
          empresaId,
          JSON.stringify({
            plan: planRow.codigo,
            venceEn: venceEn.toISOString(),
            origen: 'registro',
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
        },
        ip: req.ip,
      });

      return {
        empresa: empresa.rows[0],
        licencia: licenciaRow,
        token: signDeviceToken({
          deviceId: dispositivoRow.id,
          empresaId,
          licenseId: licenciaRow.id,
        }),
        dispositivo: dispositivoRow,
        estadoLicencia: 'pendiente',
      };
    });

    res.status(201).json(creado);
  })
);

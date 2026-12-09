import { create } from 'zustand';
import type { ResultadoLicencia } from '../licencias/verificar';

interface EstadoSync {
  sincronizando: boolean;
  pendientes: number;
  fallidas: number;
  ultimaSync: string | null;
  error: string | null;
  errorCodigo: string | null;
  licencia: ResultadoLicencia | null;
  /** Datos descargados en modo consulta por licencia vencida (sin escrituras). */
  modoConsulta: boolean;
  conectado: boolean | null;
  entendido: boolean;
  fijarSincronizando: (valor: boolean) => void;
  fijarPendientes: (pendientes: number, fallidas: number) => void;
  fijarUltimaSync: (fecha: string | null) => void;
  fijarError: (error: string | null) => void;
  fijarLicencia: (licencia: ResultadoLicencia | null) => void;
  fijarConectado: (conectado: boolean | null) => void;
  fijarEntendido: () => void;
}

export const useSync = create<EstadoSync>((set) => ({
  sincronizando: false,
  pendientes: 0,
  fallidas: 0,
  ultimaSync: null,
  error: null,
  errorCodigo: null,
  licencia: null,
  modoConsulta: false,
  conectado: null,
  entendido: false,
  fijarSincronizando: (sincronizando) => set({ sincronizando }),
  fijarPendientes: (pendientes, fallidas) => set({ pendientes, fallidas }),
  fijarUltimaSync: (ultimaSync) => set({ ultimaSync }),
  fijarError: (error) => set({ error }),
  fijarLicencia: (licencia) => set({ licencia }),
  fijarConectado: (conectado) => set({ conectado }),
  fijarEntendido: () => set({ entendido: true }),
}));

import type { Proveedor } from '../types';

export const MAX_NOMBRE_PROVEEDOR = 80;
export const MAX_CONTACTO_PROVEEDOR = 80;
export const MAX_TELEFONO_PROVEEDOR = 30;
export const MAX_PRODUCTOS_PROVEEDOR = 300;
export const MAX_NOTAS_PROVEEDOR = 500;
export const MAX_DIAS_REPOSICION = 365;

export interface ProveedorFormulario {
  nombre: string;
  contacto: string;
  telefono: string;
  productosFrecuentes: string;
  diasReposicion: string;
  notas: string;
}

export interface ProveedorDatos {
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  productosFrecuentes: string | null;
  diasReposicion: number | null;
  notas: string | null;
}

export type CampoProveedor = keyof ProveedorFormulario;

export type ResultadoValidacionProveedor =
  | { ok: true; datos: ProveedorDatos }
  | { ok: false; campo: CampoProveedor; titulo: string; mensaje: string };

export function formularioVacioProveedor(): ProveedorFormulario {
  return {
    nombre: '',
    contacto: '',
    telefono: '',
    productosFrecuentes: '',
    diasReposicion: '',
    notas: '',
  };
}

export function formularioDesdeProveedor(proveedor: Proveedor): ProveedorFormulario {
  return {
    nombre: proveedor.nombre,
    contacto: proveedor.contacto ?? '',
    telefono: proveedor.telefono ?? '',
    productosFrecuentes: proveedor.productosFrecuentes ?? '',
    diasReposicion:
      proveedor.diasReposicion === null ? '' : String(proveedor.diasReposicion),
    notas: proveedor.notas ?? '',
  };
}

const textoONulo = (texto: string): string | null => {
  const limpio = texto.trim();
  return limpio.length > 0 ? limpio : null;
};

export function validarProveedorFormulario(
  formulario: ProveedorFormulario
): ResultadoValidacionProveedor {
  const nombre = formulario.nombre.trim();
  if (nombre.length === 0) {
    return {
      ok: false,
      campo: 'nombre',
      titulo: 'Nombre requerido',
      mensaje: 'Escribe el nombre del proveedor.',
    };
  }
  if (nombre.length > MAX_NOMBRE_PROVEEDOR) {
    return {
      ok: false,
      campo: 'nombre',
      titulo: 'Nombre demasiado largo',
      mensaje: `El nombre no puede superar los ${MAX_NOMBRE_PROVEEDOR} caracteres.`,
    };
  }

  const contacto = formulario.contacto.trim();
  if (contacto.length > MAX_CONTACTO_PROVEEDOR) {
    return {
      ok: false,
      campo: 'contacto',
      titulo: 'Contacto demasiado largo',
      mensaje: `El contacto no puede superar los ${MAX_CONTACTO_PROVEEDOR} caracteres.`,
    };
  }

  const telefono = formulario.telefono.trim();
  if (telefono.length > MAX_TELEFONO_PROVEEDOR) {
    return {
      ok: false,
      campo: 'telefono',
      titulo: 'Teléfono demasiado largo',
      mensaje: `El teléfono no puede superar los ${MAX_TELEFONO_PROVEEDOR} caracteres.`,
    };
  }

  const productosFrecuentes = formulario.productosFrecuentes.trim();
  if (productosFrecuentes.length > MAX_PRODUCTOS_PROVEEDOR) {
    return {
      ok: false,
      campo: 'productosFrecuentes',
      titulo: 'Productos demasiado largos',
      mensaje: `La lista de productos frecuentes no puede superar los ${MAX_PRODUCTOS_PROVEEDOR} caracteres.`,
    };
  }

  const diasTexto = formulario.diasReposicion.trim();
  let diasReposicion: number | null = null;
  if (diasTexto.length > 0) {
    if (!/^\d+$/.test(diasTexto)) {
      return {
        ok: false,
        campo: 'diasReposicion',
        titulo: 'Días de reposición inválidos',
        mensaje: `Escribe un número entero entre 1 y ${MAX_DIAS_REPOSICION}, o deja el campo vacío.`,
      };
    }
    const dias = Number(diasTexto);
    if (!Number.isSafeInteger(dias) || dias < 1 || dias > MAX_DIAS_REPOSICION) {
      return {
        ok: false,
        campo: 'diasReposicion',
        titulo: 'Días de reposición inválidos',
        mensaje: `Escribe un número entero entre 1 y ${MAX_DIAS_REPOSICION}, o deja el campo vacío.`,
      };
    }
    diasReposicion = dias;
  }

  const notas = formulario.notas.trim();
  if (notas.length > MAX_NOTAS_PROVEEDOR) {
    return {
      ok: false,
      campo: 'notas',
      titulo: 'Notas demasiado largas',
      mensaje: `Las notas no pueden superar los ${MAX_NOTAS_PROVEEDOR} caracteres.`,
    };
  }

  return {
    ok: true,
    datos: {
      nombre,
      contacto: textoONulo(contacto),
      telefono: textoONulo(telefono),
      productosFrecuentes: textoONulo(productosFrecuentes),
      diasReposicion,
      notas: textoONulo(notas),
    },
  };
}

function normalizarBusqueda(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Busca proveedores por nombre, contacto, teléfono o productos frecuentes.
 * Ignora mayúsculas y acentos; varias palabras deben aparecer todas.
 */
export function filtrarProveedores(
  proveedores: readonly Proveedor[],
  consulta: string
): Proveedor[] {
  const terminos = normalizarBusqueda(consulta)
    .split(/\s+/)
    .map((termino) => termino.trim())
    .filter((termino) => termino.length > 0);
  if (terminos.length === 0) return [...proveedores];

  return proveedores.filter((proveedor) => {
    const texto = normalizarBusqueda(
      [
        proveedor.nombre,
        proveedor.contacto ?? '',
        proveedor.telefono ?? '',
        proveedor.productosFrecuentes ?? '',
      ].join(' ')
    );
    return terminos.every((termino) => texto.includes(termino));
  });
}

export function etiquetaReposicion(dias: number | null): string {
  if (dias === null) return 'Sin frecuencia de reposición';
  return dias === 1 ? 'Reponer cada día' : `Reponer cada ${dias} días`;
}

export function mensajeErrorProveedor(codigo: string): {
  titulo: string;
  mensaje: string;
} {
  switch (codigo) {
    case 'PROVEEDOR_INVALIDO':
      return {
        titulo: 'Datos inválidos',
        mensaje: 'Revisa los campos del proveedor e inténtalo de nuevo.',
      };
    case 'PROVEEDOR_NO_ENCONTRADO':
      return {
        titulo: 'Proveedor no encontrado',
        mensaje: 'El proveedor ya fue eliminado o no existe en este negocio.',
      };
    default:
      return {
        titulo: 'Error',
        mensaje: 'No se pudo completar la operación con el proveedor.',
      };
  }
}

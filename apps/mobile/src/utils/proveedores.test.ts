import { describe, expect, it } from 'vitest';
import type { Proveedor } from '../types';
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
} from './proveedores';

function crearProveedor(overrides: Partial<Proveedor> = {}): Proveedor {
  return {
    id: 1,
    uuid: '11111111-1111-4111-8111-111111111111',
    nombre: 'Distribuidora La Estrella',
    contacto: 'María Pérez',
    telefono: '55512345',
    productosFrecuentes: 'Refrescos y agua',
    diasReposicion: 7,
    notas: null,
    ...overrides,
  };
}

describe('validarProveedorFormulario', () => {
  it('acepta un formulario completo y recorta los espacios', () => {
    const resultado = validarProveedorFormulario({
      nombre: '  Distribuidora La Estrella  ',
      contacto: '  María  ',
      telefono: ' 55512345 ',
      productosFrecuentes: ' Refrescos, café ',
      diasReposicion: ' 7 ',
      notas: ' Entrega los lunes ',
    });
    expect(resultado).toEqual({
      ok: true,
      datos: {
        nombre: 'Distribuidora La Estrella',
        contacto: 'María',
        telefono: '55512345',
        productosFrecuentes: 'Refrescos, café',
        diasReposicion: 7,
        notas: 'Entrega los lunes',
      },
    });
  });

  it('convierte campos opcionales vacíos en null', () => {
    const resultado = validarProveedorFormulario({
      ...formularioVacioProveedor(),
      nombre: 'Mayorista Central',
      contacto: '   ',
    });
    expect(resultado).toEqual({
      ok: true,
      datos: {
        nombre: 'Mayorista Central',
        contacto: null,
        telefono: null,
        productosFrecuentes: null,
        diasReposicion: null,
        notas: null,
      },
    });
  });

  it('exige un nombre no vacío y con límite de longitud', () => {
    const vacio = validarProveedorFormulario(formularioVacioProveedor());
    expect(vacio.ok).toBe(false);
    if (!vacio.ok) expect(vacio.campo).toBe('nombre');

    const largo = validarProveedorFormulario({
      ...formularioVacioProveedor(),
      nombre: 'a'.repeat(MAX_NOMBRE_PROVEEDOR + 1),
    });
    expect(largo.ok).toBe(false);
    if (!largo.ok) expect(largo.campo).toBe('nombre');
  });

  it('valida los límites del resto de campos', () => {
    const base = { ...formularioVacioProveedor(), nombre: 'Proveedor' };

    const contacto = validarProveedorFormulario({
      ...base,
      contacto: 'a'.repeat(MAX_CONTACTO_PROVEEDOR + 1),
    });
    expect(contacto.ok).toBe(false);
    if (!contacto.ok) expect(contacto.campo).toBe('contacto');

    const telefono = validarProveedorFormulario({
      ...base,
      telefono: '1'.repeat(MAX_TELEFONO_PROVEEDOR + 1),
    });
    expect(telefono.ok).toBe(false);
    if (!telefono.ok) expect(telefono.campo).toBe('telefono');

    const productos = validarProveedorFormulario({
      ...base,
      productosFrecuentes: 'a'.repeat(MAX_PRODUCTOS_PROVEEDOR + 1),
    });
    expect(productos.ok).toBe(false);
    if (!productos.ok) expect(productos.campo).toBe('productosFrecuentes');

    const notas = validarProveedorFormulario({
      ...base,
      notas: 'a'.repeat(MAX_NOTAS_PROVEEDOR + 1),
    });
    expect(notas.ok).toBe(false);
    if (!notas.ok) expect(notas.campo).toBe('notas');
  });

  it('valida los días de reposición como entero entre 1 y 365', () => {
    const base = { ...formularioVacioProveedor(), nombre: 'Proveedor' };
    for (const valor of ['0', '366', 'abc', '2.5', '-1']) {
      const resultado = validarProveedorFormulario({ ...base, diasReposicion: valor });
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.campo).toBe('diasReposicion');
    }
    const limite = validarProveedorFormulario({
      ...base,
      diasReposicion: String(MAX_DIAS_REPOSICION),
    });
    expect(limite.ok).toBe(true);
    if (limite.ok) expect(limite.datos.diasReposicion).toBe(MAX_DIAS_REPOSICION);
  });
});

describe('formularioDesdeProveedor', () => {
  it('rellena el formulario con los datos del proveedor', () => {
    expect(formularioDesdeProveedor(crearProveedor())).toEqual({
      nombre: 'Distribuidora La Estrella',
      contacto: 'María Pérez',
      telefono: '55512345',
      productosFrecuentes: 'Refrescos y agua',
      diasReposicion: '7',
      notas: '',
    });
  });

  it('maneja proveedores con campos opcionales vacíos', () => {
    const proveedor = crearProveedor({
      contacto: null,
      telefono: null,
      productosFrecuentes: null,
      diasReposicion: null,
      notas: null,
    });
    expect(formularioDesdeProveedor(proveedor)).toEqual({
      nombre: 'Distribuidora La Estrella',
      contacto: '',
      telefono: '',
      productosFrecuentes: '',
      diasReposicion: '',
      notas: '',
    });
  });
});

describe('filtrarProveedores', () => {
  const proveedores = [
    crearProveedor({ id: 1, nombre: 'Distribuidora La Estrella', telefono: '55512345' }),
    crearProveedor({
      id: 2,
      nombre: 'Almacén Central',
      contacto: 'José Gómez',
      telefono: '52654321',
      productosFrecuentes: 'Azúcar y café',
    }),
    crearProveedor({
      id: 3,
      nombre: 'Lácteos del Valle',
      contacto: null,
      telefono: null,
      productosFrecuentes: 'Queso y leche',
    }),
  ];

  it('sin consulta devuelve todos los proveedores en una copia', () => {
    const resultado = filtrarProveedores(proveedores, '   ');
    expect(resultado).toEqual(proveedores);
    expect(resultado).not.toBe(proveedores);
  });

  it('ignora mayúsculas y acentos', () => {
    expect(filtrarProveedores(proveedores, 'almacen').map((p) => p.id)).toEqual([2]);
    expect(filtrarProveedores(proveedores, 'LACTEOS').map((p) => p.id)).toEqual([3]);
  });

  it('busca por contacto, teléfono y productos frecuentes', () => {
    expect(filtrarProveedores(proveedores, 'José').map((p) => p.id)).toEqual([2]);
    expect(filtrarProveedores(proveedores, '5551').map((p) => p.id)).toEqual([1]);
    expect(filtrarProveedores(proveedores, 'queso').map((p) => p.id)).toEqual([3]);
  });

  it('exige que todas las palabras de la consulta coincidan', () => {
    expect(filtrarProveedores(proveedores, 'café central').map((p) => p.id)).toEqual([2]);
    expect(filtrarProveedores(proveedores, 'café leche')).toEqual([]);
  });

  it('devuelve vacío cuando no hay coincidencias', () => {
    expect(filtrarProveedores(proveedores, 'inexistente')).toEqual([]);
  });
});

describe('etiquetaReposicion', () => {
  it('describe la frecuencia de reposición', () => {
    expect(etiquetaReposicion(null)).toBe('Sin frecuencia de reposición');
    expect(etiquetaReposicion(1)).toBe('Reponer cada día');
    expect(etiquetaReposicion(7)).toBe('Reponer cada 7 días');
  });
});

describe('mensajeErrorProveedor', () => {
  it('traduce los códigos conocidos y usa un mensaje genérico', () => {
    expect(mensajeErrorProveedor('PROVEEDOR_INVALIDO').titulo).toBe('Datos inválidos');
    expect(mensajeErrorProveedor('PROVEEDOR_NO_ENCONTRADO').titulo).toBe(
      'Proveedor no encontrado'
    );
    expect(mensajeErrorProveedor('OTRO').titulo).toBe('Error');
  });
});

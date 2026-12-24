import { describe, expect, it } from 'vitest';
import {
  esCorreoValido,
  esUsuarioValido,
  generarUsuarioDesdeCorreo,
  generarUsuarioDesdeNombre,
  normalizarUsuario,
} from './usuario';

describe('normalizarUsuario', () => {
  it('recorta y pasa a minúsculas', () => {
    expect(normalizarUsuario('  Ana  ')).toBe('ana');
    expect(normalizarUsuario('ANA')).toBe('ana');
    expect(normalizarUsuario('')).toBe('');
  });
});

describe('generarUsuarioDesdeNombre', () => {
  it('quita acentos, espacios y símbolos', () => {
    expect(generarUsuarioDesdeNombre('María José')).toBe('mariajose');
    expect(generarUsuarioDesdeNombre('  Café & Pan  ')).toBe('cafepan');
    expect(generarUsuarioDesdeNombre('Ñandú')).toBe('nandu');
  });

  it('conserva punto, guion y guion bajo', () => {
    expect(generarUsuarioDesdeNombre('Ana.Pérez-1')).toBe('ana.perez-1');
    expect(generarUsuarioDesdeNombre('a_b')).toBe('a_b');
  });

  it('limita a 20 caracteres', () => {
    const generado = generarUsuarioDesdeNombre('abcdefghijklmnopqrstuvwxyz');
    expect(generado).toBe('abcdefghijklmnopqrst');
    expect(generado).toHaveLength(20);
  });

  it('usa un valor por defecto si no queda nada', () => {
    expect(generarUsuarioDesdeNombre('###')).toBe('usuario');
    expect(generarUsuarioDesdeNombre('   ')).toBe('usuario');
    expect(generarUsuarioDesdeNombre('')).toBe('usuario');
  });
});

describe('esUsuarioValido', () => {
  it('acepta de 3 a 20 caracteres permitidos', () => {
    expect(esUsuarioValido('ana')).toBe(true);
    expect(esUsuarioValido('ANA')).toBe(true);
    expect(esUsuarioValido('ana_1')).toBe(true);
    expect(esUsuarioValido('ana-1')).toBe(true);
    expect(esUsuarioValido('ana.1')).toBe(true);
    expect(esUsuarioValido('a'.repeat(20))).toBe(true);
  });

  it('rechaza longitudes fuera de rango o caracteres no permitidos', () => {
    expect(esUsuarioValido('ab')).toBe(false);
    expect(esUsuarioValido('a'.repeat(21))).toBe(false);
    expect(esUsuarioValido('ana perez')).toBe(false);
    expect(esUsuarioValido('ana@perez')).toBe(false);
    expect(esUsuarioValido('maría')).toBe(false);
    expect(esUsuarioValido('')).toBe(false);
  });

  it('valida después de recortar espacios exteriores', () => {
    expect(esUsuarioValido('  ana  ')).toBe(true);
  });
});

describe('generarUsuarioDesdeCorreo', () => {
  it('usa el inicio del correo antes de la arroba', () => {
    expect(generarUsuarioDesdeCorreo('juan.perez@gmail.com')).toBe('juan.perez');
    expect(generarUsuarioDesdeCorreo('  MARIA_QA@correo.cu ')).toBe('maria_qa');
    expect(generarUsuarioDesdeCorreo('carlos-1@empresa.com')).toBe('carlos-1');
  });

  it('quita acentos y símbolos no permitidos del inicio del correo', () => {
    expect(generarUsuarioDesdeCorreo('josé+ventas@correo.com')).toBe('joseventas');
  });

  it('limita el resultado a 20 caracteres', () => {
    const usuario = generarUsuarioDesdeCorreo('abcdefghijklmnopqrstuvwxyz@correo.com');
    expect(usuario).toBe('abcdefghijklmnopqrst');
    expect(usuario).toHaveLength(20);
  });

  it('devuelve null si no hay arroba o el inicio no es un usuario válido', () => {
    expect(generarUsuarioDesdeCorreo('sin-arroba')).toBeNull();
    expect(generarUsuarioDesdeCorreo('ab@correo.com')).toBeNull();
    expect(generarUsuarioDesdeCorreo('@correo.com')).toBeNull();
  });
});

describe('esCorreoValido', () => {
  it('acepta correos con formato básico y rechaza textos incompletos', () => {
    expect(esCorreoValido('ana@correo.com')).toBe(true);
    expect(esCorreoValido('ana@correo')).toBe(false);
    expect(esCorreoValido('ana')).toBe(false);
    expect(esCorreoValido('')).toBe(false);
  });
});

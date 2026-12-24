/**
 * Normaliza el nombre de usuario que se escribe en el login.
 * Se guarda siempre en minúsculas para que el acceso no dependa del teclado.
 */
export function normalizarUsuario(valor: string): string {
  return valor.trim().toLowerCase();
}

/**
 * Convierte un nombre visible ("María José") en un usuario técnico válido
 * ("mariajose"). Se usa para migrar cuentas antiguas y para autocompletar.
 */
export function generarUsuarioDesdeNombre(nombre: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '')
    .slice(0, 20);

  return limpio || 'usuario';
}

export function esUsuarioValido(usuario: string): boolean {
  return /^[a-z0-9._-]{3,20}$/.test(normalizarUsuario(usuario));
}

export function esCorreoValido(correo: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim());
}

/**
 * Propone un usuario a partir del inicio del correo (lo anterior a la @).
 * Solo es una sugerencia: la interfaz la aplica si la persona decide usarla.
 * Devuelve null si el inicio del correo no alcanza un usuario válido.
 */
export function generarUsuarioDesdeCorreo(correo: string): string | null {
  const texto = correo.trim().toLowerCase();
  const arroba = texto.indexOf('@');
  if (arroba <= 0) return null;

  const candidato = texto
    .slice(0, arroba)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._-]+/g, '')
    .slice(0, 20);

  return esUsuarioValido(candidato) ? candidato : null;
}

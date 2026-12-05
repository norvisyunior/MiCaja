/**
 * Arranca Expo con túnel y reintenta si ngrok tarda demasiado en conectarse.
 *
 * Expo CLI sólo espera 10 segundos a ngrok (TUNNEL_TIMEOUT en AsyncNgrok.js).
 * En equipos cargados, la sesión de ngrok tarda un poco más y el CLI aborta con
 * "ngrok tunnel took too long to connect" o se queda sin túnel y cae a la LAN.
 * Este envoltorio detecta ese aviso, cierra el intento y vuelve a arrancar.
 *
 * También elimina EXPO_OFFLINE del entorno: con esa variable puesta Expo
 * desactiva la red y nunca intenta abrir el túnel (usa la URL de la LAN).
 * Deja stdout heredado y elimina EXPO_NO_QR_CODE para que Expo imprima el QR.
 *
 * Uso:
 *   npm run mobile:tunnel            # desde la raíz del monorepo
 *   npm run start:tunnel             # desde apps/mobile
 *   TUNNEL_RETRIES=5 npm run start:tunnel
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const raizMobile = resolve(aqui, '..');
const cli = resolve(raizMobile, 'node_modules', 'expo', 'bin', 'cli');

const MAX_INTENTOS = Math.max(1, Number(process.env.TUNNEL_RETRIES ?? 3));
const FALLOS = [
  /ngrok tunnel took too long to connect/i,
  /tunnel url not found[\s\S]{0,80}falling back to lan url/i,
  /ngrok_connect/i,
  /address already in use/i,
];

if (!existsSync(cli)) {
  console.error(`[tunnel] No se encontró Expo en ${cli}. Ejecuta npm install en apps/mobile.`);
  process.exit(1);
}

const argumentos = process.argv.slice(2).filter((arg) => arg !== '--offline');
let intento = 0;
let deteniendo = false;

function iniciar() {
  intento += 1;
  const entorno = { ...process.env };
  delete entorno.EXPO_OFFLINE;
  delete entorno.EXPO_NO_QR_CODE;

  const hijo = spawn(process.execPath, [cli, 'start', '--tunnel', ...argumentos], {
    cwd: raizMobile,
    env: entorno,
    // stdout y stdin heredados: Expo detecta una terminal real y muestra su QR.
    // stderr se canaliza sólo para detectar los fallos del túnel y reintentar.
    stdio: ['inherit', 'inherit', 'pipe'],
  });

  let cola = '';
  let listo = false;
  let reintentando = false;

  // "Tunnel ready." se escribe en stdout, que ahora es la terminal. Si el túnel
  // sigue vivo pasado este margen, dejamos de buscar avisos de fallo.
  const marcarListo = setTimeout(() => {
    listo = true;
  }, 30000);

  const escribirError = (datos) => {
    const texto = datos.toString();
    cola = (cola + texto).slice(-4000);
    process.stderr.write(texto);
    if (!listo && !reintentando && FALLOS.some((patron) => patron.test(cola))) {
      reintentando = true;
      clearTimeout(marcarListo);
      if (intento < MAX_INTENTOS) {
        console.error(
          `\n[tunnel] El túnel no se pudo abrir (intento ${intento}/${MAX_INTENTOS}). Reintentando...\n`
        );
      }
      hijo.kill();
    }
  };

  hijo.stderr.on('data', escribirError);

  hijo.on('exit', (codigo) => {
    clearTimeout(marcarListo);
    if (deteniendo) return;
    if (reintentando && intento < MAX_INTENTOS) {
      setTimeout(iniciar, 1500);
    } else if (reintentando) {
      console.error(
        '\n[tunnel] No se pudo abrir el túnel tras varios intentos.\n' +
          'Comprueba tu conexión y que no haya otro ngrok usando el puerto 4040.\n'
      );
      process.exitCode = 1;
    } else if (codigo && codigo !== 0) {
      process.exitCode = codigo;
    }
  });

  hijo.on('error', (error) => {
    console.error(`[tunnel] No se pudo arrancar Expo: ${error.message}`);
    process.exitCode = 1;
  });

  actual = hijo;
  return hijo;
}

let actual;
iniciar();
process.on('SIGINT', () => {
  deteniendo = true;
  actual?.kill();
  process.exit(0);
});
process.on('SIGTERM', () => {
  deteniendo = true;
  actual?.kill();
  process.exit(0);
});

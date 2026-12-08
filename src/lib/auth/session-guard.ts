'use client';

// ── Guardia de sesión (cliente) ────────────────────────────────────
// La sesión vive en una cookie httpOnly (iron-session): JavaScript no puede
// leerla ni saber cuándo expiró. La única señal fiable es la respuesta del
// servidor (401), así que este módulo centraliza esa detección para que
// TODAS las peticiones —tanto las de `apiFetch` como los `fetch` sueltos de
// las páginas— terminen en el login, y añade una sonda periódica para
// detectar la expiración aunque el usuario no esté haciendo nada.
//
// Complementa al proxy del servidor (src/proxy.ts): el proxy protege las
// navegaciones completas a /dashboard, esto protege la sesión abierta.

export const LOGIN_PATH = '/auth/login';

/** Motivos de llegada al login (se muestran como aviso en la pantalla). */
export type LoginReason = 'expired' | 'logout';

/** Endpoints donde un 401 es una respuesta normal, no una sesión expirada. */
const IGNORED_401_PATHS = ['/api/auth/login', '/api/auth/logout'];

/** Intervalo de la sonda de sesión (ms). */
const PROBE_INTERVAL_MS = 45_000;

// Una sola instalación por pestaña: el módulo se evalúa una vez por bundle.
let fetchGuardInstalled = false;

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input?.url ?? '';
}

function isIgnored401(url: string): boolean {
  try {
    const { pathname } = new URL(url, window.location.origin);
    return IGNORED_401_PATHS.includes(pathname);
  } catch {
    return false;
  }
}

/**
 * URL del login conservando la ruta actual en `next` para volver a donde
 * estaba el usuario después de autenticarse (útil en el POS táctil).
 */
export function loginUrl(reason: LoginReason = 'expired'): string {
  const params = new URLSearchParams({ reason });
  const { pathname, search } = window.location;
  if (pathname.startsWith('/dashboard')) params.set('next', pathname + search);
  return `${LOGIN_PATH}?${params.toString()}`;
}

/**
 * Navega al login. Usa `location.replace` para que el botón «atrás» no
 * devuelva al usuario a una página sin sesión (que volvería a redirigirlo).
 */
export function goToLogin(reason: LoginReason = 'expired'): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname.startsWith(LOGIN_PATH)) return;
  window.location.replace(loginUrl(reason));
}

/**
 * Envuelve `window.fetch` para detectar cualquier respuesta 401.
 * Imprescindible porque varias páginas llaman a `fetch` directamente y
 * hoy ese 401 se perdía (la página solo mostraba «error al cargar»).
 * Devuelve una función para desinstalar el envoltorio.
 */
export function installUnauthorizedFetchGuard(onUnauthorized: () => void): () => void {
  if (typeof window === 'undefined' || fetchGuardInstalled) return () => {};

  fetchGuardInstalled = true;
  const original = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await original(input, init);
    if (res.status === 401 && !isIgnored401(urlOf(input))) {
      try {
        onUnauthorized();
      } catch {
        // Un fallo del manejador no debe romper la petición del usuario
      }
    }
    return res;
  };

  return () => {
    window.fetch = original;
    fetchGuardInstalled = false;
  };
}

/**
 * Sonda periódica de sesión: consulta /api/auth/me cada PROBE_INTERVAL_MS
 * (solo con la pestaña visible y dentro del dashboard) y también al volver
 * a la pestaña. Así la expiración se detecta aunque el usuario no haga nada
 * —caso típico del POS táctil o de una pestaña abierta toda la noche—.
 */
export function startSessionExpiryProbe(onExpired: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  let stopped = false;
  let inFlight = false;

  const probe = async () => {
    if (stopped || inFlight) return;
    if (document.visibilityState !== 'visible') return;
    if (!window.location.pathname.startsWith('/dashboard')) return;

    inFlight = true;
    try {
      const res = await fetch('/api/auth/me', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (res.status === 401 && !stopped) onExpired();
    } catch {
      // Sin red o servidor caído: no es una sesión expirada, no hacer nada
    } finally {
      inFlight = false;
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') void probe();
  };

  const timer = window.setInterval(() => void probe(), PROBE_INTERVAL_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focus', onVisibilityChange);
  void probe();

  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('focus', onVisibilityChange);
  };
}

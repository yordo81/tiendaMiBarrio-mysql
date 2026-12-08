'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Toaster, toast } from '@/components/ui/toaster';
import { useAuthStore } from '@/lib/stores/auth-store';
import { UNAUTHORIZED_EVENT, type UnauthorizedEventDetail } from '@/lib/api-client';
import {
  goToLogin,
  installUnauthorizedFetchGuard,
  startSessionExpiryProbe,
} from '@/lib/auth/session-guard';

// ── Providers globales de la aplicación ────────────────────────────
// Configura React Query y el manejador de sesión expirada

export function Providers({ children }: { children: React.ReactNode }) {
  // Cliente de React Query con configuración base
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 60000, retry: 1 } } }));

  // ── Sesión expirada ──────────────────────────────────────────────
  // Se detecta por dos vías complementarias:
  //   1. Cualquier respuesta 401 (envoltorio global de fetch en
  //      session-guard: cubre `apiFetch` y los `fetch` sueltos de las
  //      páginas, que antes se limitaban a mostrar un error).
  //   2. La sonda periódica de /api/auth/me, que detecta la expiración
  //      aunque el usuario esté inactivo (POS táctil, pestaña abierta).
  // Al detectarla se muestra un aviso, se limpia el estado local y se
  // navega al login conservando la ruta para volver tras autenticarse.
  useEffect(() => {
    let notified = false;

    function handleSessionExpired(message?: string) {
      // Evitar avisos/navegaciones repetidas cuando varias llamadas
      // paralelas fallan con 401 a la vez.
      if (notified) return;
      notified = true;

      toast.warning(message ?? 'Tu sesión expiró. Inicia sesión de nuevo para continuar.');

      // Limpiar estado de autenticación persistido
      try {
        useAuthStore.getState().setUser(null);
        localStorage.removeItem('tienda-auth');
      } catch { /* ignorar errores de storage */ }

      // Breve espera para que el aviso sea visible antes de navegar.
      // La cookie es httpOnly: la limpia el servidor (proxy / logout).
      setTimeout(() => goToLogin('expired'), 900);

      // Re-armar para reportar expiraciones posteriores
      setTimeout(() => { notified = false; }, 10_000);
    }

    function handleUnauthorizedEvent(e: Event) {
      const detail = (e as CustomEvent<UnauthorizedEventDetail>).detail;
      handleSessionExpired(detail?.message);
    }

    const uninstallFetchGuard = installUnauthorizedFetchGuard(() => handleSessionExpired());
    const stopProbe = startSessionExpiryProbe(() => handleSessionExpired());

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorizedEvent);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorizedEvent);
      uninstallFetchGuard();
      stopProbe();
    };
  }, []);

  return <QueryClientProvider client={qc}>{children}<Toaster /></QueryClientProvider>;
}

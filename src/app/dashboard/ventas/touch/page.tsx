'use client';
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Fragment } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search, ScanBarcode, Minus, Plus, Trash2, ShoppingCart, X, CheckCircle, Check,
  Banknote, Landmark, Wallet, HandCoins, Package, History,
  Receipt, AlertTriangle, Loader2, Store, User, Keyboard, Delete,
  TabletSmartphone, Phone, PhoneOff, ChevronDown, KeyRound, LogOut, Play, Square, Clock3, Coins,
  ChevronLeft, ChevronRight,
} from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';
import { formatCurrency, formatMoney, formatNumber, cn, findProductByBarcode, formatDateTime } from '@/lib/utils';
import { normalizePhone } from '@/lib/validate';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useSettingsStore } from '@/lib/stores/settings-store';
import { usePosSelector } from '@/hooks/use-pos';
import { toast } from '@/components/ui/toaster';
import { playScanBeep } from '@/lib/scan-beep';
import { notifyShiftChanged, notifyShiftSummaryChanged, SHIFT_CHANGED_EVENT, SHIFT_SUMMARY_CHANGED_EVENT } from '@/lib/shift-events';
import { printReceipt, buildReceiptFromSale, fetchDefaultTicketPrinter } from '@/lib/receipt';
import { convertAmount, roundToNickel, r2 } from '@/lib/currency';
import Modal from '@/components/ui/Modal';
import SearchableSelect from '@/components/ui/SearchableSelect';
import ThemeToggle from '@/components/ui/ThemeToggle';
import OpenShiftModal from '@/components/shifts/OpenShiftModal';
import ChangePasswordModal from '@/components/users/ChangePasswordModal';

// ── Punto de venta táctil ─────────────────────────────────────────
// Interfaz adaptada de "touch-point-shop" para pantallas táctiles:
// búsqueda por código de barras o nombre, catálogo por categorías y
// carrito siempre visible. Exclusiva para el rol vendedor: el resto de
// roles conserva la ventana modal de venta en /dashboard/ventas.

type AnyRecord = Record<string, unknown>;
type PayMethod = 'cash' | 'transfer' | 'mixed' | 'credit' | 'oferta';
interface CartLine { product: AnyRecord; quantity: number; unit_price: number; }
// Tipo de moneda: 'cash' = física (solo efectivo), 'digital' = solo transferencia
type CurrencyType = 'cash' | 'digital';
type CurrencyOption = { code: string; name: string; symbol: string; is_base: boolean; currencyType: CurrencyType; rate: number; /** Referencia al dólar: 1 USD = X moneda */ usdRate?: number | null; rateUpdatedAt?: string | null };

// El número de paso (1, 2, 3, 4) se muestra en la tarjeta del método.
const PAY_METHODS: { id: PayMethod; label: string; icon: typeof Banknote; desc: string; step: number }[] = [
  { id: 'cash', label: 'Efectivo', icon: Banknote, desc: 'Billetes o monedas', step: 1 },
  { id: 'transfer', label: 'Transferencia', icon: Landmark, desc: 'Pago bancario', step: 2 },
  { id: 'mixed', label: 'Mixto', icon: Wallet, desc: 'Efectivo + transferencia', step: 3 },
  // Crédito: queda como deuda; solo se muestra a dueño y administrador (canUseCredit)
  // Oferta: cobro en varias monedas (como el mixto multi-moneda) con total a
  // cobrar negociado editable en el paso 3. Exclusiva de dueño y
  // administrador (canUseOffer): se oculta al resto de perfiles.
  { id: 'oferta', label: 'Oferta', icon: HandCoins, desc: 'Varias monedas · precio a tratar', step: 4 },
  { id: 'credit', label: 'Crédito', icon: HandCoins, desc: 'Queda como deuda · precio a tratar', step: 5 },
];

// Descripciones alternativas del paso 2 cuando se cobra en moneda extranjera
const PAY_METHOD_DESC_FOREIGN: Partial<Record<PayMethod, string>> = {
  cash: 'Recibes la plata en esa moneda',
  transfer: 'El cliente paga desde su banco',
  mixed: 'Efectivo + transferencia',
};

function currencyPaymentLabel(code: string | null, currencies: CurrencyOption[]): string {
  if (!code) return 'Efectivo';
  const c = currencies.find(cur => cur.code === code);
  return c ? `${c.symbol} ${c.code} — ${c.name}` : code;
}

// ── Borrador del pedido (localStorage, por usuario) ─────────────
// Conserva el pedido en curso entre recargas: líneas con cantidad por
// producto y almacén de salida. Se limpia al completar la venta, al
// vaciar el carrito o al iniciar una nueva.
const DRAFT_PREFIX = 'tmb-pos-draft';

interface PosDraft {
  v: 1;
  cart: { productId: string; quantity: number }[];
  locationId?: string;
  savedAt: number;
}

function draftKey(userId: string) { return `${DRAFT_PREFIX}:${userId}`; }

// ── Moneda de cobro por defecto ─────────────────────────────
// Siempre arranca en la MONEDA BASE: si el cliente paga en otra moneda,
// el vendedor la selecciona explícitamente en el modal de cobro y esa
// elección vale solo para la venta en curso.

function loadDraft(userId: string): PosDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const d = JSON.parse(raw) as PosDraft;
    if (d?.v !== 1 || !Array.isArray(d.cart)) return null;
    return d;
  } catch { return null; }
}

function saveDraft(userId: string, d: PosDraft) {
  try { localStorage.setItem(draftKey(userId), JSON.stringify(d)); } catch { /* sin almacenamiento */ }
}

function clearDraft(userId: string) {
  try { localStorage.removeItem(draftKey(userId)); } catch { /* sin almacenamiento */ }
}

// Etiqueta visual para atajos de teclado
function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd
      className="inline-flex items-center justify-center min-w-6 px-1.5 py-0.5 rounded-md text-[10px] font-semibold"
      style={{
        backgroundColor: 'var(--bg-tertiary)',
        color: 'var(--text-secondary)',
        border: '1px solid var(--border-primary)',
        boxShadow: '0 1px 0 var(--border-primary)',
      }}
    >
      {children}
    </kbd>
  );
}

function ProductImage({ product }: { product: AnyRecord }) {
  const [failed, setFailed] = useState(false);
  const url = String(product.image_url ?? '');
  if (!url || failed) {
    return (
      <div
        className="aspect-square w-full rounded-xl flex items-center justify-center border"
        style={{ backgroundColor: 'var(--bg-tertiary)', borderColor: 'var(--border-primary)' }}
      >
        <Package className="w-10 h-10" style={{ color: 'var(--text-tertiary)' }} />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={String(product.name)}
      loading="lazy"
      onError={() => setFailed(true)}
      className="aspect-square w-full rounded-xl object-cover"
    />
  );
}

export default function TouchPosPage() {
  const { user, setUser } = useAuthStore();
  const router = useRouter();
  const settings = useSettingsStore(s => s.settings);
  const settingsLoaded = useSettingsStore(s => s.loaded);
  const loadSettings = useSettingsStore(s => s.load);

  const [mounted, setMounted] = useState(false);
  const [products, setProducts] = useState<AnyRecord[]>([]);
  const [locations, setLocations] = useState<AnyRecord[]>([]);
  const [customers, setCustomers] = useState<AnyRecord[]>([]);
  const [locationStock, setLocationStock] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Todo');
  const searchRef = useRef<HTMLInputElement>(null);
  // Marca que ya se intentó restaurar el pedido guardado (evita borrarlo
  // con el carrito vacío antes de que carguen los datos)
  const draftRestoredRef = useRef(false);
  // Arrastre horizontal de la fila de categorías (clic y deslizar)
  const categoriesRef = useRef<HTMLDivElement>(null);
  const categoryDragRef = useRef<{ startX: number; scrollLeft: number; moved: number; pointerId: number } | null>(null);
  const categorySuppressClickRef = useRef(false);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [locationId, setLocationId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [payMethod, setPayMethod] = useState<PayMethod>('cash');
  const [cashReceived, setCashReceived] = useState(0);
  const [amountTransfer, setAmountTransfer] = useState(0);
  const [transferPhone, setTransferPhone] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [saving, setSaving] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [cartOpen, setCartOpen] = useState(false); // carrito en móvil
  const [keypadOpen, setKeypadOpen] = useState(false); // teclado numérico en pantalla
  // Modal de cobro paso a paso: 1 = método de pago, 2 = moneda de pago
  // (mixto: selección múltiple de monedas), 3 = efectivo recibido y montos,
  // 4 = resumen y confirmación.
  const [payStep, setPayStep] = useState(1);
  interface LastSalePayment { method: string; amount: number; currency: string | null; symbol: string | null; }
  const [lastSale, setLastSale] = useState<{ id: string; total: number; change: number; method: PayMethod; partial?: boolean; currency?: { code: string; symbol: string; rate: number; usdRate?: number | null } | null; payments?: LastSalePayment[] } | null>(null);

  const [currencies, setCurrencies] = useState<CurrencyOption[]>([]);
  const [saleCurrency, setSaleCurrency] = useState('');

  // ── Mixto multi-moneda: el total se reparte entre varias monedas y se
  // emite un comprobante por moneda (marcado como COBRO PARCIAL). El método
  // de cada moneda lo fija su tipo: físicas → efectivo, digitales → transferencia.
  interface PartialPart { currency: string; method: 'cash' | 'transfer'; amount: number; }
  const [multiCurrency, setMultiCurrency] = useState(false);
  const [payParts, setPayParts] = useState<PartialPart[]>([]);
  // ── Oferta: total a cobrar negociado ──
  // El vendedor edita el TOTAL A COBRAR en el paso 3 del asistente de cobro;
  // el total se reparte automáticamente entre las líneas del pedido.
  const [offerTotal, setOfferTotal] = useState(0);
  // Crédito: el dueño y el administrador también pueden negociar el total a
  // cobrar (igual que en la oferta) al registrar una venta a crédito.
  const canNegotiateCredit = user?.role === 'owner' || user?.role === 'admin';

  // Solo monedas con tasa de pago mayor que cero
  const activeCurrencies = useMemo(() => currencies.filter(c => c.is_base || Number(c.rate) > 0), [currencies]);

  // Monedas admitidas según el método: efectivo → físicas, transferencia →
  // digitales, mixto → ambas. El crédito se registra en la moneda base.
  const currenciesForMethod = useCallback((method: PayMethod): CurrencyOption[] => {
    if (method === 'cash') return activeCurrencies.filter(c => c.currencyType === 'cash');
    if (method === 'transfer') return activeCurrencies.filter(c => c.currencyType === 'digital');
    return activeCurrencies;
  }, [activeCurrencies]);

  const stepCurrencies = useMemo(
    () => (payMethod === 'credit' ? activeCurrencies : currenciesForMethod(payMethod)),
    [activeCurrencies, currenciesForMethod, payMethod]
  );
  // El mixto multi-moneda (selección de varias monedas con montos por parte)
  // aplica al método mixto y al método oferta.
  const useMultiCurrencyUI = (payMethod === 'mixed' || payMethod === 'oferta') && stepCurrencies.length > 1;

  // Menú de usuario y turno de caja
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [showOpenShift, setShowOpenShift] = useState(false);
  const [showCloseShift, setShowCloseShift] = useState(false);
  const [closeShift, setCloseShift] = useState<AnyRecord | null>(null);
  // closingByCurrency: monto contado por moneda ('' = sin declarar).
  // Al cerrar se declara el efectivo de CADA moneda física con la que se cobró.
  const [closeForm, setCloseForm] = useState({ closing_cash: 0, notes: '', closingByCurrency: {} as Record<string, string> });
  const [shiftBusy, setShiftBusy] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const userMenuButtonRef = useRef<HTMLButtonElement>(null);
  // Fecha de venta (solo para usuarios autorizados a cambiar fecha)
  const [saleDate, setSaleDate] = useState(''); // '' = fecha actual

  const isSeller = mounted && (user?.role === 'seller' || user?.role === 'admin' || user?.role === 'owner');
  const { workMode, posId, setPosId, posOptions, openShifts, hasOpenShift, resetPos, refreshPos } = usePosSelector(isSeller);

  // En modo por turnos solo se puede cobrar si la caja seleccionada tiene un
  // turno de ventas abierto. Sin turno, el botón Cobrar queda bloqueado.
  const canCharge = workMode !== 'shifts' || (!!posId && hasOpenShift(posId));

  // Vendedor asociado a una caja: en modo por turnos trabaja fijo en su punto
  // de venta (almacén). No puede cambiar de caja ni de almacén en el POS táctil.
  const assignedPosId = user?.pos_id ?? null;
  const posLocked = isSeller && workMode === 'shifts' && !!assignedPosId;
  const assignedLocationName = posLocked
    ? String(locations.find(l => String(l.id) === locationId)?.name ?? 'Cargando…')
    : '';
  const assignedPosName = posLocked
    ? String(posOptions.find(p => String(p.id) === assignedPosId)?.name ?? 'Tu caja')
    : '';

  // ── Turno de caja del vendedor ─────────────────────────────────
  // El turno propio es el de la caja asignada al vendedor (o el que él
  // mismo abrió si no tiene caja fija).
  const myOpenShift = workMode === 'shifts'
    ? (openShifts.find(s => String(s.pos_id) === String(assignedPosId ?? '')) ?? openShifts.find(s => String(s.user_id) === user?.id) ?? null)
    : null;
  const myShiftSummary = (myOpenShift?.summary ?? null) as { total_sales: number; sales_count?: number; total_cash: number; expected_cash: number; base_currency?: string; cash_by_currency?: { code: string; amount: number; rate?: number }[] } | null;
  const openPosIds = new Set(openShifts.map(s => String(s.pos_id)));

  // ── Arqueo por moneda del turno propio (modal de cierre) ──────
  // Cada moneda con efectivo esperado (> 0) es una moneda física con la que
  // se cobró en efectivo: al cerrar se declara cuánto se contó de cada una.
  // El total en base se recalcula con las tasas congeladas del resumen.
  const myCloseBaseCode = String(myShiftSummary?.base_currency ?? '');
  const myCloseCountable = (() => {
    const byCur = myShiftSummary?.cash_by_currency ?? [];
    const baseEntry = byCur.find(c => c.code === myCloseBaseCode);
    const others = byCur.filter(c => c.amount > 0 && c.code !== 'BASE' && c.code !== myCloseBaseCode);
    return [
      ...(baseEntry ? [{ code: myCloseBaseCode, amount: baseEntry.amount, rate: 1 }] : []),
      ...others.map(c => ({ code: c.code, amount: c.amount, rate: Number(c.rate ?? 0) })),
    ];
  })();
  const multiCurrencyClose = myCloseCountable.length > 1;
  const closeFormValid =
    myCloseCountable.length === 0 || myCloseCountable.every(c => !!closeForm.closingByCurrency[c.code]?.trim());
  const closeDeclaredTotal = myCloseCountable.reduce(
    (a, c) => a + (parseFloat(closeForm.closingByCurrency[c.code] ?? '') || 0) * (c.rate > 0 ? c.rate : 1),
    0
  );

  // Abre el modal de cobro (siempre en el paso 1). En modo turnos refresca el
  // estado de las cajas para que el bloqueo por turno cerrado esté al día.
  const openPayModal = useCallback(() => {
    if (workMode === 'shifts') refreshPos();
    setPayStep(1);
    setShowPay(true);
    setCartOpen(false);
  }, [workMode, refreshPos]);

  // Cierra el modal de cobro (mantiene los datos si el vendedor retoma la venta)
  function closePayModal() {
    setShowPay(false);
    setPayStep(1);
  }

  // Avanza de paso validando lo imprescindible de cada uno
  function requestStep(next: number) {
    if (next > 1 && !payMethod) return;
    if (next > 2 && payCurrencyStepInvalid()) {
      if (multiCurrency && payParts.length === 0) toast.error('Marca al menos una moneda del cobro');
      return;
    }
    // Oferta/crédito: el total negociado (paso 3) debe ser mayor que 0
    if (next > 3 && isNegotiatedSale && !(chargeTotal > 0)) {
      toast.error(isOfferSale ? 'El total de la oferta debe ser mayor que 0' : 'El total a crédito debe ser mayor que 0');
      return;
    }
    if (next > 3 && multiCurrency) {
      if (partialOverpay) {
        toast.error(`Los montos superan el total a cobrar (${fmtMoney(chargeTotal)})`);
        return;
      }
      // Oferta: se puede cobrar solo una parte (el resto queda como deuda del
      // cliente). El mixto multi-moneda debe cubrir el total de la venta.
      if (!partialCovers && !isOfferSale) {
        toast.error(`Los montos no cubren el total. Falta ≈ ${formatMoney(Math.max(0, partialRemainBase), baseCurrency?.symbol, baseCurrency?.code)}`);
        return;
      }
      if (isOfferPartial && !customerId) {
        toast.error('Para cobrar solo una parte de la oferta selecciona el cliente (el resto queda como deuda)');
        return;
      }
    }
    if (next > 3 && !multiCurrency && payMethod === 'mixed' && (amountTransfer <= 0 || amountTransfer >= cartTotal)) {
      toast.error('Indica un monto de transferencia menor que el total');
      return;
    }
    // El efectivo recibido debe cubrir lo debido: sin dinero suficiente no se
    // avanza al resumen ni se confirma el cobro.
    if (next > 3 && !multiCurrency && insufficientCash) {
      toast.error(`El efectivo recibido no cubre lo debido. Faltan ${formatMoney(Math.max(0, r2(cashDue - cashReceived)), saleCurrency ? activeCurrency?.symbol : baseCurrency?.symbol, saleCurrency ? (activeCurrency?.code ?? null) : (baseCurrency?.code ?? null))}`);
      return;
    }
    setPayStep(next);
  }

  // Bloqueos del paso 2 (moneda de pago): el crédito exige cliente, el
  // teléfono de la transferencia, si se escribió, debe ser válido y el mixto
  // multi-moneda exige al menos una moneda marcada.
  function payCurrencyStepInvalid(): boolean {
    // Crédito: exige cliente
    if (payMethod === 'credit' && !customerId) return true;
    // Transferencia: teléfono opcional, pero si se escribió debe ser válido
    if (payMethod === 'transfer' && transferPhone.trim() && !transferPhoneValid) return true;
    // Mixto multi-moneda: al menos una moneda seleccionada
    if (multiCurrency && payParts.length === 0) return true;
    return false;
  }

  // Mantener el turno y su resumen al día: al abrir/cerrar turno desde el
  // menú de usuario o al registrar ventas, se refrescan cajas y turnos.
  useEffect(() => {
    if (!isSeller) return;
    const onShiftEvent = () => refreshPos();
    window.addEventListener(SHIFT_CHANGED_EVENT, onShiftEvent);
    window.addEventListener(SHIFT_SUMMARY_CHANGED_EVENT, onShiftEvent);
    return () => {
      window.removeEventListener(SHIFT_CHANGED_EVENT, onShiftEvent);
      window.removeEventListener(SHIFT_SUMMARY_CHANGED_EVENT, onShiftEvent);
    };
  }, [isSeller, refreshPos]);

  // Cerrar el menú de usuario al hacer clic fuera
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        userMenuRef.current && !userMenuRef.current.contains(e.target as Node) &&
        userMenuButtonRef.current && !userMenuButtonRef.current.contains(e.target as Node)
      ) {
        setUserMenuOpen(false);
      }
    };
    if (userMenuOpen) document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [userMenuOpen]);

  // Cierra el turno propio con arqueo de caja
  function openCloseShift() {
    if (!myOpenShift) return;
    setCloseShift(myOpenShift);
    setCloseForm({ closing_cash: 0, notes: '', closingByCurrency: {} });
    setShowCloseShift(true);
  }

  async function handleCloseShift() {
    if (!closeShift) return;
    setShiftBusy(true);
    try {
      // Desglose del contado por moneda: cada moneda con efectivo esperado
      // se declara aparte (el servidor convierte a base con la tasa del turno
      // y valida que estén todas las monedas).
      const closingByCurrency = Object.entries(closeForm.closingByCurrency)
        .map(([code, value]) => ({ code, amount: parseFloat(value) }))
        .filter(p => !isNaN(p.amount) && p.amount >= 0);
      await api.closeShift(String(closeShift.id), {
        closing_cash: multiCurrencyClose ? closeDeclaredTotal : closeForm.closing_cash,
        notes: closeForm.notes,
        closing_cash_by_currency: closingByCurrency.length > 0 ? closingByCurrency : undefined,
      });
      toast.success('Turno cerrado con arqueo');
      setShowCloseShift(false);
      setCloseShift(null);
      setCloseForm({ closing_cash: 0, notes: '', closingByCurrency: {} });
      refreshPos();
      notifyShiftChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al cerrar el turno');
    } finally {
      setShiftBusy(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    router.push('/auth/login');
  }

  // Cargar configuración del negocio (nombre/logo) una sola vez
  useEffect(() => { loadSettings(); }, [loadSettings]);
  useEffect(() => { setMounted(true); }, []);

  // Guard de acceso: vendedores, administradores y dueños pueden usar el POS táctil.
  useEffect(() => {
    if (!mounted) return;
    if (!user) { router.replace('/dashboard'); return; }
    if (user.role === 'warehouse') { router.replace('/dashboard/ventas'); return; }
  }, [mounted, user, router]);

  // Cargar productos, clientes y almacenes
  useEffect(() => {
    if (!isSeller) return;
    let alive = true;
    Promise.all([api.getProducts(), api.getLocations(), api.getCustomers()])
      .then(([p, l, c]) => {
        if (!alive) return;
        setProducts(p);
        setLocations(l);
        setCustomers(c);
        setLocationId(prev => prev || (l.length > 0 ? String(l[0].id) : ''));
      })
      .catch(() => toast.error('Error al cargar datos'));
    // Cargar monedas (con la fecha de actualización de cada tasa para el
    // aviso de tasa desactualizada) y restaurar la preferencia del vendedor
    fetch('/api/currencies').then(r => r.json()).then(d => {
      if (!alive) return;
      const raw = d.currencies as { code: string; name: string; symbol: string; is_base: boolean; currency_type?: string; rates: Record<string, number>; usd_rate?: number | null }[];
      const baseCode = raw?.find(c => c.is_base)?.code ?? '';
      const ratesUpdatedAt = (d.rates_updated_at ?? {}) as Record<string, string>;
      const list: CurrencyOption[] = (raw ?? []).map(c => ({
        code: c.code, name: c.name, symbol: c.symbol, is_base: c.is_base,
        // Física (efectivo) o digital (transferencia)
        currencyType: c.currency_type === 'digital' ? 'digital' : 'cash',
        // Tasa hacia la base: 1 unidad = rate unidades base. La base = 1.
        // Una extranjera sin tasa registrada queda a 0 (no se puede cobrar).
        rate: c.is_base ? 1 : (c.rates?.[baseCode] ?? 0),
        // Referencia al dólar: 1 USD = X moneda (lo que muestra la UI)
        usdRate: c.usd_rate ?? null,
        // Toda tasa se guarda como fila USD → moneda
        rateUpdatedAt: c.is_base ? null : (ratesUpdatedAt[`USD->${c.code}`] ?? null),
      }));
      setCurrencies(list);
      // La moneda activa siempre es la BASE al cargar (saleCurrency = '').
    }).catch(() => {});
    return () => { alive = false; };
  }, [isSeller]);

  // Fijar la caja y el almacén del vendedor asociado (modo por turnos):
  // el almacén de salida es el del punto de venta asignado y la caja es la suya.
  useEffect(() => {
    if (!posLocked || !assignedPosId) return;
    setPosId(assignedPosId);
    const assigned = posOptions.find(p => String(p.id) === assignedPosId);
    if (assigned?.location_id) setLocationId(String(assigned.location_id));
  }, [posLocked, assignedPosId, posOptions, setPosId]);

  // El almacén de salida por defecto es el del PUNTO DE VENTA seleccionado:
  // al cambiar la caja en el modal de cobro, el almacén se sincroniza
  // automáticamente (el vendedor puede cambiarlo a mano después).
  useEffect(() => {
    if (workMode !== 'shifts' || !posId || posLocked) return;
    const pos = posOptions.find(p => String(p.id) === String(posId));
    const loc = pos?.location_id ? String(pos.location_id) : '';
    if (loc && locations.some(l => String(l.id) === loc)) setLocationId(loc);
  }, [workMode, posId, posOptions, locations, posLocked]);

  // Enfocar la búsqueda al entrar para escanear de inmediato
  useEffect(() => {
    if (isSeller) setTimeout(() => searchRef.current?.focus(), 150);
  }, [isSeller]);

  // ── Venta rápida por teclado ──────────────────────────────────
  // Atajos globales: F1 busca · F4 vacía · F9 cobra · Esc limpia ·
  // +/− ajusta la cantidad del último artículo · Enter agrega.
  // No interfiere mientras se escribe en un input.
  useEffect(() => {
    if (!isSeller) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      // En la pantalla de éxito, Enter o Escape inician una nueva venta
      if (lastSale) {
        if (e.key === 'Enter' || e.key === 'Escape') {
          resetSale();
          setLastSale(null);
          setTimeout(() => searchRef.current?.focus(), 50);
        }
        return;
      }
      // El modal de cobro gestiona sus propias teclas
      if (showPay) return;
      // Con el teclado en pantalla abierto se sigue aceptando la entrada
      // física: dígitos/asterisco alimentan la búsqueda y Enter confirma,
      // para que el lector de código de barras no deje de funcionar.
      if (keypadOpen) {
        if (e.key === 'Escape') { setKeypadOpen(false); return; }
        if (e.key === 'Enter') { e.preventDefault(); commitSearch(); return; }
        if (e.key === 'Backspace') { e.preventDefault(); setQuery(q => q.slice(0, -1)); return; }
        if (e.key.length === 1 && /^[\d*]$/.test(e.key)) {
          e.preventDefault();
          setQuery(q => (q ? q + e.key : (e.key === '*' ? q : e.key)));
        }
        return;
      }
      if (e.key === 'F1') {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        setKeypadOpen(true);
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        if (cart.length > 0) emptyCart();
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        if (cart.length === 0) {
          toast.info('El pedido está vacío');
          return;
        }
        if (hasStockIssues()) {
          toast.error('Revisa el stock del pedido antes de cobrar');
          return;
        }
        if (!canCharge) {
          toast.error('No hay un turno de ventas abierto. Abre un turno para poder cobrar.');
          return;
        }
        openPayModal();
        return;
      }
      if (e.key === 'Escape') {
        if (cartOpen) { setCartOpen(false); return; }
        if (query) {
          setQuery('');
          searchRef.current?.focus();
        }
        return;
      }
      // + / − sobre el último artículo del carrito (solo fuera de inputs)
      if (!inInput && (e.key === '+' || e.key === '=' || e.key === '-') && cart.length > 0) {
        const last = cart[cart.length - 1];
        e.preventDefault();
        changeQty(last.product.id, e.key === '-' ? -1 : 1);
        return;
      }
      // Enter fuera de un input: agrega la coincidencia de la búsqueda
      if (!inInput && e.key === 'Enter' && query.trim()) {
        e.preventDefault();
        commitSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSeller, cart, query, cartOpen, keypadOpen, showPay, lastSale, locations, canCharge, openPayModal]);

  // Stock por almacén de salida
  useEffect(() => {
    if (!locationId) { setLocationStock({}); return; }
    api.getLocationStock(locationId)
      .then(rows => {
        const map: Record<string, number> = {};
        (rows as { product_id: string; quantity: number }[]).forEach(r => {
          map[r.product_id] = Number(r.quantity);
        });
        setLocationStock(map);
      })
      .catch(() => setLocationStock({}));
  }, [locationId]);

  // Recalcular precios del carrito al cambiar la moneda de cobro o las tasas
  // de la BD (el total se convierte al vuelo: precio en CUP ÷ tasa cuando se
  // cobra en USD)
  useEffect(() => {
    if (cart.length === 0 || currencies.length === 0) return;
    const newPrices = cart.map(item => getConvertedPrice(Number(item.product.sale_price), String(item.product.sale_currency ?? '')));
    const newTotal = cart.reduce((a, item, idx) => a + item.quantity * newPrices[idx], 0);
    // Oferta: el total negociado conserva su proporción (mismo descuento)
    // cuando cambian los precios de lista por conversión de moneda o tasas.
    if ((payMethod === 'oferta' || payMethod === 'credit') && offerTotal > 0 && cartTotal > 0 && newTotal > 0 && Math.abs(newTotal - cartTotal) > 0.005) {
      setOfferTotal(Math.round(offerTotal * (newTotal / cartTotal) * 100) / 100);
    }
    setCart(prev => prev.map((item, idx) => ({
      ...item,
      unit_price: newPrices[idx],
    })));
  }, [saleCurrency, currencies]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Restaurar el pedido guardado tras recargar la página ─────
  useEffect(() => {
    if (!isSeller || !user || draftRestoredRef.current) return;
    if (products.length === 0) return; // esperar a que carguen los datos
    draftRestoredRef.current = true;
    const draft = loadDraft(user.id);
    if (!draft || draft.cart.length === 0) return;
    const byId = new Map(products.map(p => [String(p.id), p]));
    const lines: CartLine[] = [];
    draft.cart.forEach(({ productId, quantity }) => {
      const p = byId.get(productId);
      if (!p) return;
      const qty = Math.max(0.01, Number(quantity) || 1);
      // Tope por stock global para no restaurar cantidades imposibles; el
      // stock por almacén se valida al cobrar (hasStockIssues). El precio
      // unitario se recalcula con la tasa vigente hacia la moneda de cobro.
      const globalStock = Number(p.stock ?? 0);
      lines.push({ product: p, quantity: globalStock > 0 ? Math.min(qty, globalStock) : qty, unit_price: getConvertedPrice(Number(p.sale_price), String(p.sale_currency ?? '')) });
    });
    if (lines.length === 0) return;
    setCart(lines);
    // El vendedor asignado a una caja siempre trabaja en su almacén: el
    // pedido guardado no puede cambiarlo.
    if (draft.locationId && !posLocked && locations.some(l => String(l.id) === draft.locationId)) {
      setLocationId(draft.locationId);
    }
    toast.info('Pedido en curso restaurado');
  }, [isSeller, user, products, locations]);

  // ── Guardar el pedido en curso en cada cambio ─────────────────
  useEffect(() => {
    if (!isSeller || !user || !draftRestoredRef.current) return;
    if (cart.length === 0) return;
    saveDraft(user.id, {
      v: 1,
      cart: cart.map(i => ({ productId: String(i.product.id), quantity: i.quantity })),
      locationId: locationId || undefined,
      savedAt: Date.now(),
    });
  }, [isSeller, user, cart, locationId]);

  const getAvailableStock = useCallback((product: AnyRecord): number => {
    if (locationId) {
      // Con almacén de salida seleccionado se usa el stock específico de ese
      // almacén. Si el producto no tiene registro allí (la API lo elimina al
      // agotarse), se considera agotado (0) y no se muestra ni se puede vender.
      return locationStock[String(product.id)] ?? 0;
    }
    return Number(product.stock ?? 0);
  }, [locationId, locationStock]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      const c = String(p.category_name ?? '').trim();
      if (c) set.add(c);
    });
    return ['Todo', ...[...set].sort((a, b) => a.localeCompare(b))];
  }, [products]);

  const filteredProducts = useMemo(() => {
    // "Cantidad por código" (2*75012345): filtrar por el código, no por la
    // cadena completa, para que el producto se muestre mientras se escribe.
    const raw = query.trim();
    const qtyMatch = raw.match(/^(\d+)\s*[*x]\s*(.+)$/i);
    const q = (qtyMatch ? qtyMatch[2].trim() : raw).toLowerCase();
    return products
      .filter(p => {
        const inCat = category === 'Todo' || String(p.category_name ?? '').trim() === category;
        const inQuery = !q
          || String(p.name).toLowerCase().includes(q)
          || String(p.barcode ?? '').toLowerCase().includes(q);
        // Solo productos con existencia en el almacén de salida
        return inCat && inQuery && getAvailableStock(p) > 0;
      })
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [products, query, category, getAvailableStock]);

  const cartTotal = cart.reduce((a, i) => a + i.quantity * i.unit_price, 0);
  const cartCount = cart.reduce((a, i) => a + i.quantity, 0);

  // ── Oferta: total negociado ──
  // El vendedor edita el TOTAL A COBRAR en el paso 3 del cobro. El total se
  // reparte proporcionalmente entre las líneas (precios unitarios de 2
  // decimales) para que la suma que calcula el servidor coincida exactamente
  // con lo cobrado.
  const isOfferSale = payMethod === 'oferta';
  const isCreditSale = payMethod === 'credit';
  // Precio negociable: la oferta siempre; el crédito para dueño/admin.
  const isNegotiatedSale = isOfferSale || (isCreditSale && canNegotiateCredit);
  const offerPrices = useMemo(() => {
    const out: Record<string, number> = {};
    if (cart.length === 0) return out;
    const target = Math.round(offerTotal * 100) / 100;
    // Sin total válido o igual al de lista: precios normales del pedido.
    if (!(target > 0) || Math.abs(target - cartTotal) < 0.005) {
      cart.forEach(i => { out[String(i.product.id)] = i.unit_price; });
      return out;
    }
    const scale = target / cartTotal;
    cart.forEach(i => {
      // Mínimo 0.01: el servidor solo acepta precios custom mayores que 0
      out[String(i.product.id)] = Math.max(0.01, Math.round(i.unit_price * scale * 100) / 100);
    });
    // Residuo del redondeo (centavos): se absorbe en la línea con menor
    // cantidad (cantidad 1 = cualquier centavo es ajustable exactamente).
    const actual = cart.reduce((a, i) => a + i.quantity * out[String(i.product.id)], 0);
    const cents = Math.round((target - actual) * 100);
    if (cents !== 0) {
      const lines = [...cart].sort((a, b) => a.quantity - b.quantity);
      const divider = lines.find(l => Number.isInteger(l.quantity) && l.quantity > 0 && cents % l.quantity === 0);
      const line = divider ?? lines[0];
      const q = line.quantity > 0 ? line.quantity : 1;
      const id = String(line.product.id);
      out[id] = Math.max(0.01, Math.round((out[id] + cents / 100 / q) * 100) / 100);
    }
    return out;
  }, [cart, offerTotal, cartTotal]);
  const linePrice = (i: CartLine): number => {
    const v = offerPrices[String(i.product.id)];
    return v != null && v > 0 ? v : i.unit_price;
  };
  // Suma REAL que se registrará (puede diferir ± centavos por redondeo cuando
  // todas las cantidades son mayores que 1).
  const offerActual = cart.reduce((a, i) => a + i.quantity * linePrice(i), 0);
  // Total a cobrar según el método: oferta usa el total negociado.
  const chargeTotal = isNegotiatedSale ? offerActual : cartTotal;

  // Equivalente del total en cada moneda activa: base → tal cual;
  // extranjeras → dividir por su tasa.
  const totalByCurrency = useMemo(() => {
    const map: Record<string, number> = {};
    activeCurrencies.forEach(c => {
      map[c.code] = c.is_base
        ? Math.round(chargeTotal * 100) / 100
        : (c.rate > 0 ? Math.round((chargeTotal / c.rate) * 100) / 100 : 0);
    });
    return map;
  }, [activeCurrencies, chargeTotal]);

  // ── Moneda activa del pedido ──────────────────────────────
  const activeCurrency = currencies.find(c => c.code === saleCurrency) ?? null;
  const baseCurrency = currencies.find(c => c.is_base) ?? null;
  const isForeignSale = !!activeCurrency && !activeCurrency.is_base;
  // Total equivalente en moneda base (con la tasa de la moneda elegida)
  const cartTotalBase = isForeignSale && activeCurrency ? Math.round(chargeTotal * activeCurrency.rate * 100) / 100 : chargeTotal;
  // Aviso de tasa desactualizada: sin fecha de actualización o con más de 24 h
  const RATE_STALE_HOURS = 24;
  const rateAgeHours = (() => {
    if (!isForeignSale) return null;
    // El dólar es la referencia: su tasa nunca está desactualizada
    if (activeCurrency?.code === 'USD') return 0;
    if (!activeCurrency?.rateUpdatedAt) return null;
    const t = new Date(String(activeCurrency.rateUpdatedAt).replace(' ', 'T') + 'Z').getTime();
    if (isNaN(t)) return null;
    return Math.floor((Date.now() - t) / 3_600_000);
  })();
  const rateIsStale = rateAgeHours == null || rateAgeHours >= RATE_STALE_HOURS;
  // Formato de montos del pedido con la moneda activa (símbolo real)
  const activeSymbol = isForeignSale ? activeCurrency?.symbol : (baseCurrency?.symbol ?? null);
  const activeCode = isForeignSale ? activeCurrency?.code : (baseCurrency?.code ?? null);
  const fmtMoney = (n: number) => formatMoney(n, activeSymbol, activeCode);

  // ── Mixto multi-moneda: conversión y cobertura por moneda ─────
  // Monto de una parte expresado en la moneda base.
  const partBaseAmount = (p: PartialPart): number =>
    convertAmount(p.amount, p.currency || (baseCurrency?.code ?? null), baseCurrency?.code ?? null, currencies);
  // Total cubierto por todas las partes (en moneda base) y lo que falta.
  const partialCoveredBase = r2(payParts.reduce((a, p) => a + partBaseAmount(p), 0));
  const partialRemainBase = r2(cartTotalBase - partialCoveredBase);
  // El cobro multi-moneda es válido cuando las partes cubren el total (± 0.01).
  const partialCovers = partialCoveredBase + 0.01 >= cartTotalBase;
  // Oferta pagada en parte: el total negociado ya está aplicado y el cliente
  // paga ahora solo una parte (repartida entre monedas); el resto queda como
  // deuda suya. El mixto multi-moneda sigue exigiendo cubrir el total.
  const isOfferPartial = isOfferSale && partialCoveredBase > 0.01 && !partialCovers;
  const partialOverpay = partialCoveredBase > cartTotalBase + 0.05;
  // Resto a cubrir por una parte concreta, expresado en SU moneda (múltiplo de 0.05).
  function partialPartRemain(idx: number): number {
    const others = r2(payParts.reduce((a, p, i) => a + (i === idx ? 0 : partBaseAmount(p)), 0));
    const code = payParts[idx]?.currency || (baseCurrency?.code ?? null);
    return Math.max(0, roundToNickel(convertAmount(r2(cartTotalBase - others), baseCurrency?.code ?? null, code, currencies)));
  }
  // Activa/desactiva el cobro en varias monedas (mixto multi-moneda). Al
  // activarlo arranca con dos monedas: la de la venta y una del tipo opuesto
  // (efectivo + transferencia). El método de cada parte lo fija su tipo.
  function togglePartialPay(on: boolean) {
    setMultiCurrency(on);
    setCashReceived(0);
    setAmountTransfer(0);
    if (!on) { setPayParts([]); return; }
    // '' = moneda base (igual que en el selector de moneda de pago)
    const primary = saleCurrency || '';
    const typeOf = (code: string): CurrencyType =>
      activeCurrencies.find(c => (c.is_base ? '' : c.code) === code)?.currencyType ?? 'cash';
    // El método de cada parte lo fija el tipo de su moneda: físicas → efectivo,
    // digitales → transferencia.
    const methodOf = (type: CurrencyType): 'cash' | 'transfer' => (type === 'digital' ? 'transfer' : 'cash');
    const primaryType = typeOf(primary);
    // La segunda parte prioriza una moneda del tipo opuesto (efectivo + transferencia)
    const others = activeCurrencies
      .map(c => ({ value: c.is_base ? '' : c.code, type: c.currencyType }))
      .filter(c => c.value !== primary)
      .sort((a, b) => (a.type === primaryType ? 1 : 0) - (b.type === primaryType ? 1 : 0));
    const second = others[0];
    setPayParts([
      { currency: primary, method: methodOf(primaryType), amount: 0 },
      { currency: second ? second.value : primary, method: methodOf(second ? second.type : primaryType), amount: 0 },
    ]);
  }

  // Cambia la moneda del pedido (elección puntual para esta venta; cada
  // nuevo cobro vuelve a arrancar en la moneda base). El crédito se registra
  // siempre en la moneda base.
  function changeSaleCurrency(code: string) {
    setSaleCurrency(code);
  }

  function hasStockIssues(): boolean {
    return cart.some(i => i.quantity > getAvailableStock(i.product));
  }

  // Precio convertido a la moneda de cobro seleccionada.
  // La moneda del producto (sale_currency; NULL = moneda base) se convierte
  // con las tasas vigentes: base → extranjera DIVIDE por la tasa; extranjera
  // → base MULTIPLICA; entre extranjeras pasa por la base.
  function getConvertedPrice(productSalePrice: number, productSaleCurrency?: string | null): number {
    const converted = convertAmount(productSalePrice, productSaleCurrency, saleCurrency || null, currencies);
    // Sin monedas de 1 centavo: TODO precio convertido se redondea hacia
    // arriba al múltiplo de 0.05 (5 centavos) para cobrar con dinero real.
    return roundToNickel(converted);
  }

  // Moneda nativa del precio de un producto (NULL = moneda base)
  function productNativeCurrency(p: AnyRecord): CurrencyOption {
    const code = p.sale_currency ? String(p.sale_currency).toUpperCase() : (baseCurrency?.code ?? '');
    return currencies.find(c => c.code === code) ?? { code, name: code, symbol: '', is_base: !p.sale_currency, currencyType: 'cash', rate: 1 };
  }

  // Precio del producto en su MONEDA NATIVA (con equivalente convertido a la
  // moneda de cobro cuando difiere): la tarjeta muestra siempre el precio
  // real fijado en el inventario.
  function productPriceHtml(p: AnyRecord) {
    const native = productNativeCurrency(p);
    const nativePrice = Number(p.sale_price ?? 0);
    const converted = getConvertedPrice(nativePrice, p.sale_currency ? String(p.sale_currency) : null);
    const differs = native.code !== activeCode;
    return (
      <>
        <p className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
          {formatMoney(nativePrice, native.symbol || undefined, native.code || undefined)}
          {p.unit ? <span className="text-[10px] font-normal uppercase ml-1" style={{ color: 'var(--text-tertiary)' }}>{String(p.unit)}</span> : null}
        </p>
        {differs && (
          <p className="mt-0.5 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
            ≈ {fmtMoney(converted)} al cobrar
          </p>
        )}
      </>
    );
  }

  // Agrega un producto al carrito. Con qty>1 (venta rápida por teclado)
  // se respeta el stock disponible y se avisa si la cantidad se recorta.
  // La cantidad se calcula dentro del updater para no perder incrementos
  // con llamadas rápidas (doble Enter o escáner + clic).
  function addToCart(p: AnyRecord, qty = 1) {
    const avail = getAvailableStock(p);
    if (avail <= 0) {
      toast.error(`${String(p.name)} está agotado`);
      return;
    }
    const ex = cart.find(i => i.product.id === p.id);
    if (ex && ex.quantity >= avail) {
      toast.warning(`Stock máximo alcanzado para ${String(p.name)} (${formatNumber(avail, 1)})`);
    } else if (!ex && qty > avail) {
      toast.warning(`Solo hay ${formatNumber(avail, 1)} disponibles de ${String(p.name)}`);
    }
    setCart(prev => {
      const found = prev.find(i => i.product.id === p.id);
      const nextQty = Math.min((found?.quantity ?? 0) + qty, avail);
      if (found) {
        return prev.map(i => i.product.id === p.id ? { ...i, quantity: nextQty } : i);
      }
      return [...prev, { product: p, quantity: nextQty, unit_price: getConvertedPrice(Number(p.sale_price), String(p.sale_currency ?? '')) }];
    });
    playScanBeep();
  }

  function changeQty(id: unknown, delta: number) {
    const line = cart.find(i => i.product.id === id);
    if (!line) return;
    const avail = getAvailableStock(line.product);
    if (delta > 0 && line.quantity >= avail) {
      toast.warning(`Stock máximo alcanzado (${formatNumber(avail, 1)})`);
      return;
    }
    setCart(prev =>
      prev
        .map(i => i.product.id === id ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i)
        .filter(i => i.quantity > 0)
    );
  }

  function removeLine(id: unknown) {
    setCart(prev => prev.filter(i => i.product.id !== id));
  }

  // Ejecuta la búsqueda o el ingreso rápido por teclado. Soporta:
  //  - código de barras exacto             → 75012345
  //  - cantidad + código                   → 2*75012345 (o 2x75012345)
  //  - nombre con coincidencia única       → arroz
  function commitSearch() {
    const q = query.trim();
    if (!q) return;
    // Sintaxis de cantidad: N*CODIGO o NxCODIGO
    const m = q.match(/^(\d+)\s*[*x]\s*(.+)$/i);
    if (m) {
      const qty = Math.max(1, parseInt(m[1], 10) || 1);
      const rest = m[2].trim();
      const exact = findProductByBarcode(products, rest);
      if (exact) {
        if (getAvailableStock(exact) <= 0) {
          toast.error(`${String(exact.name)} está agotado en este almacén`);
          return;
        }
        addToCart(exact, qty);
        setQuery('');
        searchRef.current?.focus();
        return;
      }
      const byName = products.filter(p => getAvailableStock(p) > 0 && String(p.name).toLowerCase().includes(rest.toLowerCase()));
      if (byName.length === 1) {
        addToCart(byName[0], qty);
        setQuery('');
        searchRef.current?.focus();
        return;
      }
      // Código parcial (p. ej. sin ceros a la izquierda): si solo hay una
      // coincidencia por código de barras, se agrega esa.
      const byBarcode = products.filter(p => getAvailableStock(p) > 0 && String(p.barcode ?? '').toLowerCase().includes(rest.toLowerCase()));
      if (byBarcode.length === 1) {
        addToCart(byBarcode[0], qty);
        setQuery('');
        searchRef.current?.focus();
        return;
      }
      toast.error(`No se encontró "${rest}"`);
      return;
    }
    const exact = findProductByBarcode(products, q);
    if (exact) {
      if (getAvailableStock(exact) <= 0) {
        toast.error(`${String(exact.name)} está agotado en este almacén`);
        return;
      }
      addToCart(exact);
      setQuery('');
      searchRef.current?.focus();
      return;
    }
    if (filteredProducts.length === 1) {
      addToCart(filteredProducts[0]);
      setQuery('');
      searchRef.current?.focus();
      return;
    }
    // Sin coincidencia exacta: el grid ya muestra los resultados filtrados
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    commitSearch();
  }

  // ── Arrastre horizontal de categorías ─────────────────────────
  // Mantén presionado y desliza (clic + mover) para recorrer la fila de
  // categorías. Un deslizamiento no cambia la categoría seleccionada.
  function startCategoryDrag(e: React.PointerEvent<HTMLDivElement>) {
    const el = categoriesRef.current;
    if (!el) return;
    categoryDragRef.current = { startX: e.clientX, scrollLeft: el.scrollLeft, moved: 0, pointerId: e.pointerId };

    const onMove = (ev: PointerEvent) => {
      const st = categoryDragRef.current;
      if (!st || ev.pointerId !== st.pointerId) return;
      const dx = ev.clientX - st.startX;
      st.moved = Math.max(st.moved, Math.abs(dx));
      el.scrollLeft = st.scrollLeft - dx;
    };
    const onUp = (ev: PointerEvent) => {
      const st = categoryDragRef.current;
      if (!st || ev.pointerId !== st.pointerId) return;
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      categoryDragRef.current = null;
      if (st.moved > 6) {
        categorySuppressClickRef.current = true;
        requestAnimationFrame(() => { categorySuppressClickRef.current = false; });
      }
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }

  // Vacía el carrito y elimina el pedido guardado en el navegador
  function emptyCart() {
    setCart([]);
    if (user) clearDraft(user.id);
  }

  function resetSale() {
    emptyCart();
    // El vendedor asociado a una caja conserva su almacén y su caja fijos
    if (!posLocked) {
      setLocationId(locations.length > 0 ? String(locations[0].id) : '');
      resetPos();
    }
    setPayMethod('cash');
    setCashReceived(0);
    setAmountTransfer(0);
    setMultiCurrency(false);
    setPayParts([]);
    setOfferTotal(0); // limpia el total negociado de la oferta
    setSaleCurrency(''); // el próximo cobro arranca en la moneda base
    setTransferPhone('');
    setTransferRef('');
    setCustomerId('');
    setSaleDate('');
  }

  // Efectivo que aplica al total según el método (para el cálculo de cambio)
  const cashDue = payMethod === 'cash' ? cartTotal : payMethod === 'mixed' ? (amountTransfer > 0 ? cartTotal - amountTransfer : 0) : 0;
  const change = cashReceived - cashDue;
  // El efectivo recibido debe cubrir lo debido (±0.01): se exige siempre que
  // el método incluya efectivo. Sin registrarlo (0) no se puede confirmar.
  const cashCovers = payMethod === 'transfer' || payMethod === 'credit' || r2(cashReceived + 0.01) >= cashDue;
  const insufficientCash = (payMethod === 'cash' || payMethod === 'mixed') && !cashCovers;

  // Teléfono celular cubano: +53 opcional + 5 + 7 dígitos (8 en total)
  const transferPhoneNormalized = transferPhone.trim() ? normalizePhone(transferPhone) : '';
  const transferPhoneValid = !!transferPhoneNormalized && /^(\+?53)?5\d{7}$/.test(transferPhoneNormalized);

  // Referencia de la transferencia: ID de pago + teléfono del cliente
  function transferDetails(): string | null {
    const parts: string[] = [];
    if (transferRef.trim()) parts.push(`ID pago: ${transferRef.trim().toUpperCase()}`);
    if (transferPhone.trim()) parts.push(`Tel: ${transferPhone.trim()}`);
    return parts.length ? parts.join(' · ') : null;
  }

  async function printSaleTicket(res: unknown, total: number) {
    await loadSettings();
    const s = useSettingsStore.getState().settings;
    if (s?.receipt_auto_print === false) return;
    const method = s?.receipt_print_method ?? 'browser';
    const width = s?.receipt_printer_width ?? '80';
    try {
      const r = res as AnyRecord;
      const printer = method === 'usb' ? await fetchDefaultTicketPrinter() : null;
      const common = {
        sale: r,
        items: (r.items ?? []) as AnyRecord[],
        businessName: s?.business_name ?? 'TiendaMiBarrio',
        logoUrl: s?.logo_url ?? null,
        // Moneda de la venta para el ticket (símbolo real + tasa y
        // equivalente en base cuando se cobró en moneda extranjera)
        baseCurrencyCode: baseCurrency?.code ?? null,
        baseCurrencySymbol: baseCurrency?.symbol ?? null,
      };
      const activePartialParts = multiCurrency ? payParts.filter(p => p.amount > 0) : [];
      if (activePartialParts.length > 0) {
        // Desglose COMPLETO del cobro (todas las monedas) para CADA comprobante:
        // así el cliente ve en un solo ticket en qué monedas pagó.
        const allPayments = activePartialParts.map(part => {
          const cur = currencies.find(c => c.code === part.currency) ?? baseCurrency ?? null;
          return {
            method: part.method,
            amount: part.amount,
            // En el ticket se muestra el código de la moneda (incluso la base)
            currency_code: part.currency || (baseCurrency?.code ?? null),
            currency_symbol: cur?.symbol ?? null,
          };
        });
        // Un comprobante por moneda: todos llevan los productos y cantidades,
        // el desglose por moneda y el rótulo COBRO PARCIAL; cada uno indica a
        // qué parte (moneda y monto) corresponde.
        for (const part of activePartialParts) {
          const cur = currencies.find(c => c.code === part.currency) ?? baseCurrency ?? null;
          await printReceipt(
            buildReceiptFromSale({
              ...common,
              payMethod: part.method,
              partial: true,
              cash: part.method === 'cash' ? part.amount : 0,
              transfer: part.method === 'transfer' ? part.amount : 0,
              notes: part.method === 'transfer' ? (transferDetails() || null) : null,
              payments: allPayments,
              partialPart: {
                method: part.method,
                amount: part.amount,
                currency_code: part.currency || (baseCurrency?.code ?? null),
                currency_symbol: cur?.symbol ?? null,
              },
            }),
            { method, width, printer }
          );
          // Pausa breve entre comprobantes para no solapar los trabajos de impresión
          await new Promise(resolve => setTimeout(resolve, 400));
        }
      } else {
        await printReceipt(
          buildReceiptFromSale({
            ...common,
            payMethod,
            cash: payMethod === 'cash' ? total : payMethod === 'mixed' ? cartTotal - amountTransfer : 0,
            transfer: payMethod === 'transfer' ? total : payMethod === 'mixed' ? amountTransfer : 0,
            notes: transferDetails() || null,
          }),
          { method, width, printer }
        );
      }
    } catch (e) {
      toast.error(`Venta registrada, pero no se pudo imprimir el ticket: ${e instanceof Error ? e.message : 'error desconocido'}`);
    }
  }

  async function handleConfirm() {
    if (cart.length === 0) return;
    // Cobro en varias monedas: partes con monto, y deben cubrir el total
    const partialParts = multiCurrency ? payParts.filter(p => p.amount > 0) : [];
    // Hay transferencia si el método la usa o si alguna parte multi-moneda la usa
    const hasTransfer = multiCurrency
      ? partialParts.some(p => p.method === 'transfer')
      : (payMethod === 'transfer' || (payMethod === 'mixed' && amountTransfer > 0));
    if (multiCurrency) {
      if (partialParts.length === 0) {
        toast.error('Agrega al menos un monto al cobro');
        return;
      }
      if (partialOverpay) {
        toast.error(`Los montos superan el total a cobrar (${fmtMoney(chargeTotal)})`);
        return;
      }
      // Oferta con cobro parcial: el resto queda como deuda del cliente.
      if (!partialCovers && !isOfferSale) {
        toast.error(`Los montos no cubren el total. Falta ≈ ${formatMoney(Math.max(0, partialRemainBase), baseCurrency?.symbol, baseCurrency?.code)}`);
        return;
      }
      if (isOfferPartial && !customerId) {
        toast.error('Para cobrar solo una parte de la oferta selecciona el cliente (el resto queda como deuda)');
        return;
      }
    }
    // Oferta/crédito: el total negociado debe ser mayor que 0
    if (isNegotiatedSale && !(chargeTotal > 0)) {
      toast.error(isOfferSale ? 'El total de la oferta debe ser mayor que 0' : 'El total a crédito debe ser mayor que 0');
      return;
    }
    // Mixto en una sola moneda: exige un monto de transferencia parcial (menor que el total)
    if (!multiCurrency && payMethod === 'mixed') {
      if (amountTransfer <= 0 || amountTransfer >= cartTotal) {
        toast.error('Indica un monto de transferencia menor que el total');
        return;
      }
    }
    // El efectivo recibido debe cubrir lo debido: sin dinero suficiente no se
    // registra la venta.
    if (!multiCurrency && insufficientCash) {
      toast.error(`El efectivo recibido no cubre lo debido. Faltan ${fmtMoney(Math.max(0, r2(cashDue - cashReceived)))}`);
      return;
    }
    // Crédito: exige cliente. La venta queda pendiente y suma el saldo
    // en la cuenta del cliente.
    if (payMethod === 'credit' && !customerId) {
      toast.error('Las ventas a crédito requieren seleccionar un cliente');
      return;
    }
    // ID de pago opcional: solo letras y números, hasta 13 caracteres
    if (hasTransfer && transferRef.trim() && !/^[A-Za-z0-9]{1,13}$/.test(transferRef.trim())) {
      toast.error('El ID de pago solo puede contener letras y números (máximo 13)');
      return;
    }
    // En modo turnos se requiere un turno de ventas abierto en la caja
    if (workMode === 'shifts' && !canCharge) {
      toast.error('No hay un turno de ventas abierto en esta caja. Abre un turno para poder cobrar.');
      return;
    }
    // Teléfono celular cubano opcional para los pagos con transferencia:
    // solo se valida el formato cuando el usuario ingresa uno.
    if (hasTransfer && transferPhone.trim()) {
      const phone = normalizePhone(transferPhone);
      if (!phone || !/^(\+?53)?5\d{7}$/.test(phone)) {
        toast.error('Ingresa un teléfono celular cubano válido para la transferencia (Ej: +53 55280263)');
        return;
      }
    }
    const stockErrors = cart.filter(i => i.quantity > getAvailableStock(i.product));
    if (stockErrors.length > 0) {
      const names = stockErrors.map(i => `${String(i.product.name)} (disponible: ${formatNumber(getAvailableStock(i.product), 1)}, solicitado: ${formatNumber(i.quantity, 1)})`).join(', ');
      toast.error(`Stock insuficiente: ${names}`);
      return;
    }
    setSaving(true);
    try {
      const total = chargeTotal;
      const res = await api.createSale({
        items: cart.map(i => ({
          product_id: i.product.id,
          quantity: i.quantity,
          // Oferta/crédito: el precio de venta FINAL negociado se envía por línea
          // (el servidor acepta precios custom de dueño/admin).
          unit_price: isNegotiatedSale ? linePrice(i) : i.unit_price,
          cost: Number(i.product.cost ?? 0),
        })),
        // Moneda de la venta: '' = moneda base. La tasa se congela en el
        // servidor con el valor vigente de la BD.
        currency_code: saleCurrency || null,
        // Total al precio de lista: el servidor lo guarda solo si es mayor
        // que el total cobrado (para mostrar el descuento en el ticket).
        list_total: isOfferSale ? cartTotal : null,
        payment: multiCurrency
          ? {
              // Cobro en varias monedas: el servidor crea una fila de pago por
              // cada parte; el método real (efectivo/transferencia) va en cada
              // una. En oferta, el método general de la venta queda como
              // 'oferta' (la validación de cobertura usa sus partes).
              method: isOfferSale ? 'oferta' : 'cash',
              parts: partialParts.map(p => ({
                currency_code: p.currency || null,
                amount_cash: p.method === 'cash' ? p.amount : 0,
                amount_transfer: p.method === 'transfer' ? p.amount : 0,
                notes: p.method === 'transfer' ? transferDetails() : null,
              })),
            }
          : {
              method: payMethod,
              // Un solo pago en la moneda de la venta (el servidor congela la tasa)
              amount_cash: payMethod === 'cash' ? total : payMethod === 'mixed' ? cartTotal - amountTransfer : 0,
              amount_transfer: payMethod === 'transfer' ? total : payMethod === 'mixed' ? amountTransfer : 0,
              // La referencia (ID de pago + teléfono) se guarda en el pago
              notes: (payMethod === 'transfer' || payMethod === 'mixed') ? transferDetails() : null,
            },
        customer_id: customerId || null,
        location_id: locationId || null,
        pos_id: workMode === 'shifts' ? posId || null : null,
        notes: null,
        date: saleDate || undefined, // '' = fecha actual del servidor
      });
      toast.success('Venta registrada');
      notifyShiftSummaryChanged();
      await printSaleTicket(res, total);
      // Actualizar el stock mostrado para la siguiente venta
      Promise.all([api.getProducts(), locationId ? api.getLocationStock(locationId) : Promise.resolve([])])
        .then(([p, stockRows]) => {
          setProducts(p);
          const map: Record<string, number> = {};
          (stockRows as { product_id: string; quantity: number }[]).forEach(r => {
            map[r.product_id] = Number(r.quantity);
          });
          setLocationStock(map);
        })
        .catch(() => {});
      const changeAmt = cashReceived > cashDue ? cashReceived - cashDue : 0;
      // La venta quedó registrada: ya no debe restaurarse este pedido
      if (user) clearDraft(user.id);
      // Desglose de los pagos registrados para la pantalla de éxito
      const salePayments: LastSalePayment[] = (((res as AnyRecord).payments ?? []) as AnyRecord[]).map(p => {
        const cur = currencies.find(c => c.code === String(p.currency_code ?? ''));
        return {
          method: String(p.method ?? 'cash'),
          amount: Number(p.amount_cash ?? 0) + Number(p.amount_transfer ?? 0),
          currency: p.currency_code ? String(p.currency_code) : null,
          symbol: cur?.symbol ?? null,
        };
      });
      setLastSale({
        id: String((res as AnyRecord).id ?? ''),
        total,
        change: changeAmt,
        method: payMethod,
        partial: multiCurrency,
        currency: isForeignSale && activeCurrency ? { code: activeCurrency.code, symbol: activeCurrency.symbol, rate: activeCurrency.rate, usdRate: activeCurrency.usdRate ?? null } : null,
        payments: salePayments,
      });
      setShowPay(false);
      setCartOpen(false);
      setSaleDate(''); // Resetear a fecha actual
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al registrar la venta');
    } finally {
      setSaving(false);
    }
  }

  function renderCart() {
    return (
      <>
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center pt-14 text-center px-4">
              <ShoppingCart className="w-10 h-10 mb-3" style={{ color: 'var(--text-tertiary)' }} />
              <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>
                Escanea o toca un producto para agregarlo al pedido.
              </p>
            </div>
          ) : (
            cart.map(line => (
              <div key={String(line.product.id)} className="rounded-xl border p-3" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }}>
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 flex-shrink-0 overflow-hidden rounded-lg border" style={{ borderColor: 'var(--border-primary)' }}>
                    <ProductImage product={line.product} />
                  </div>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{String(line.product.name)}</p>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
                      {fmtMoney(line.unit_price)}
                      {line.product.unit ? <span className="uppercase"> / {String(line.product.unit)}</span> : null}
                    </p>
                  </div>
                  <button
                    aria-label={`Eliminar ${String(line.product.name)} del pedido`}
                    onClick={() => removeLine(line.product.id)}
                    className="-m-1 p-1.5 rounded-md transition-colors hover:text-red-400 flex-shrink-0"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 rounded-lg border p-1" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-secondary)' }}>
                    <button
                      aria-label={`Quitar una unidad de ${String(line.product.name)}`}
                      onClick={() => changeQty(line.product.id, -1)}
                      className="flex w-8 h-8 items-center justify-center rounded-md text-sm active:bg-[var(--bg-muted)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-7 text-center text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{formatNumber(line.quantity, 0)}</span>
                    <button
                      aria-label={`Agregar una unidad de ${String(line.product.name)}`}
                      onClick={() => changeQty(line.product.id, 1)}
                      className="flex w-8 h-8 items-center justify-center rounded-md text-sm active:bg-[var(--bg-muted)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{fmtMoney(line.quantity * line.unit_price)}</span>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="border-t p-4 sm:p-5 space-y-3" style={{ borderColor: 'var(--border-primary)' }}>
          {(() => {
            const issues = hasStockIssues();
            return (
              <>
                <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-secondary)' }}>
                  <span>Artículos</span>
                  <span>{formatNumber(cartCount, 0)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Total
                    {isOfferSale && Math.abs(offerActual - cartTotal) > 0.005 && (
                      <span className="ml-2 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded" style={{ backgroundColor: 'var(--brand-600)', color: '#fff' }}>
                        Oferta
                      </span>
                    )}
                  </span>
                  <span className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
                    {fmtMoney(chargeTotal)}
                    {isOfferSale && Math.abs(offerActual - cartTotal) > 0.005 && (
                      <span className="ml-2 text-sm font-normal line-through" style={{ color: 'var(--text-tertiary)' }}>{fmtMoney(cartTotal)}</span>
                    )}
                  </span>
                </div>
                {/* Total dual: equivalente en la otra moneda (base ↔ extranjera) */}
                {cart.length > 0 && (isForeignSale
                  ? <p className="text-xs text-right" style={{ color: 'var(--text-tertiary)' }}>
                      ≈ {formatMoney(cartTotalBase, baseCurrency?.symbol, baseCurrency?.code)} en {baseCurrency?.code ?? 'moneda base'}
                    </p>
                  : (currencies.filter(c => !c.is_base).length > 0
                    ? (() => {
                        const cur = currencies.find(c => !c.is_base);
                        return <p className="text-xs text-right" style={{ color: 'var(--text-tertiary)' }}>
                          ≈ {formatMoney(Math.round((chargeTotal / (cur?.rate || 1)) * 100) / 100, cur?.symbol, cur?.code)} en {cur?.code}
                        </p>;
                      })()
                    : null))}
                {issues && !saving && (
                  <p className="text-xs flex items-center gap-1.5 text-red-400">
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                    Algunos productos exceden el stock disponible. Revisa el pedido.
                  </p>
                )}
                {!canCharge && (
                  <p className="text-xs flex items-center gap-1.5 text-yellow-400">
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                    No hay un turno de ventas abierto en la caja. Abre un turno para poder cobrar.
                  </p>
                )}
                <button
                  onClick={openPayModal}
                  disabled={cart.length === 0 || issues || saving || !canCharge}
                  className="w-full rounded-xl py-4 text-lg font-semibold text-white transition-all active:scale-[0.98] disabled:opacity-40 shadow-lg"
                  style={{ backgroundColor: 'var(--brand-600)', boxShadow: '0 10px 25px -5px color-mix(in srgb, var(--brand-500) 40%, transparent)' }}
                >
                  {saving ? 'Registrando...' : `Cobrar ${cart.length > 0 ? fmtMoney(chargeTotal) : ''}`}
                </button>
              </>
            );
          })()}
        </div>
      </>
    );
  }

  // ── Módulo desactivado desde Configuración ──
  // El dueño puede ocultar el POS táctil (Configuración → Operación →
  // Módulos del sistema): la página muestra un aviso con salida a Ventas.
  if (isSeller && settingsLoaded && settings?.enable_touch_pos === false) {
    return (
      <div className="flex h-screen items-center justify-center p-6" style={{ backgroundColor: 'var(--bg-primary)' }}>
        <div className="card w-full max-w-md">
          <EmptyState
            icon={TabletSmartphone}
            title="POS táctil desactivado"
            description="El punto de venta táctil está desactivado. Registra tus ventas desde la página de ventas, o pídele al dueño activarlo en Configuración → Operación → Módulos del sistema."
            action={<Link href="/dashboard/ventas" className="btn-primary">Ir a Ventas</Link>}
          />
        </div>
      </div>
    );
  }

  // ── Guard de acceso: pantalla de carga mientras se valida ──
  if (!isSeller) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--brand-500)' }} />
      </div>
    );
  }

  // ── Permiso: cambiar fecha de venta ──
  // Solo usuarios con el permiso 'sales.change_date' pueden modificar la fecha.
  const canChangeDate = user?.role === 'owner' || user?.role === 'admin' ||
    Boolean(user?.permissions?.some(p => p.module === 'sales' && p.actions.includes('update')));

  // Venta a crédito: permitida solo para el dueño y el administrador
  const canUseCredit = user?.role === 'owner' || user?.role === 'admin';
  // Oferta: solo dueño y administrador pueden vender a precio negociado
  const canUseOffer = user?.role === 'owner' || user?.role === 'admin';

  // Fecha de hoy (local) en formato YYYY-MM-DD: valor por defecto del
  // selector de fecha de venta.
  const todayLocal = new Date().toLocaleDateString('en-CA');

  return (
    <div className="flex h-screen flex-col overflow-hidden select-none" style={{ backgroundColor: 'var(--bg-primary)' }}>
      {/* ── Encabezado ── */}
      <header className="flex items-center justify-between gap-3 border-b px-4 sm:px-6 h-14 flex-shrink-0" style={{ borderColor: 'var(--border-primary)', backgroundColor: 'var(--bg-secondary)' }}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 bg-brand-600 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden">
            {settings?.logo_url ? (
              <img src={settings.logo_url} alt="" className="w-full h-full object-contain p-0.5" />
            ) : (
              <Store className="w-4 h-4 text-white" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold truncate leading-tight" style={{ color: 'var(--text-primary)' }}>
              {settings?.business_name ?? 'TiendaMiBarrio'}
            </p>
            <p className="text-[10px] uppercase tracking-wider truncate" style={{ color: 'var(--text-tertiary)' }}>
              Punto de venta táctil
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Total de ventas del turno (solo modo por turnos, con turno abierto) */}
          {workMode === 'shifts' && myOpenShift && (
            <div
              className="hidden md:flex items-center gap-2 text-xs text-green-400 bg-green-500/10 border border-green-500/20 px-3 py-1.5 rounded-xl"
              title={`Turno abierto en ${String(myOpenShift.pos_name ?? 'la caja')} · ${formatNumber(myShiftSummary?.sales_count ?? 0, 0)} venta(s) · ${formatCurrency(myShiftSummary?.total_sales ?? 0)} en ventas`}
            >
              <Clock3 className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate max-w-[190px]">
                {String(myOpenShift.pos_name ?? 'Caja')} · {formatNumber(myShiftSummary?.sales_count ?? 0, 0)} venta(s) · {formatCurrency(myShiftSummary?.total_sales ?? 0)}
              </span>
            </div>
          )}

          <div className="hidden sm:flex items-center" title="Cambiar tema">
            <ThemeToggle compact />
          </div>
          <Link
            href="/dashboard/ventas"
            className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors hover:bg-[var(--bg-tertiary)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <History className="w-4 h-4" />
            Historial
          </Link>

          {/* Menú de usuario: turno de caja, contraseña y sesión */}
          <div className="relative">
            <button
              ref={userMenuButtonRef}
              onClick={() => setUserMenuOpen(v => !v)}
              className={cn(
                'flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-all duration-200 border',
                userMenuOpen
                  ? 'bg-brand-500/15 text-brand-400 border-brand-500/30'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] border-transparent'
              )}
              title="Menú de usuario"
            >
              <div className="w-7 h-7 rounded-full flex items-center justify-center" style={{ backgroundColor: 'var(--bg-tertiary)' }}>
                <User className="w-3.5 h-3.5" style={{ color: 'var(--text-tertiary)' }} />
              </div>
              <span className="hidden sm:block text-sm font-medium max-w-[100px] truncate" style={{ color: 'var(--text-primary)' }}>
                {String(user?.name ?? 'Vendedor')}
              </span>
              <ChevronDown className={cn('w-3 h-3 transition-transform duration-200', userMenuOpen && 'rotate-180')} style={{ color: 'var(--text-tertiary)' }} />
            </button>

            {userMenuOpen && (
              <div
                ref={userMenuRef}
                className="absolute right-0 top-full mt-2 w-64 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-primary)] shadow-2xl shadow-black/30 z-50 overflow-hidden"
              >
                {/* Cabecera con datos del usuario */}
                <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-primary)]">
                  <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--bg-tertiary)' }}>
                    <span className="text-sm font-semibold" style={{ color: 'var(--brand-400)' }}>
                      {user?.name?.charAt(0)?.toUpperCase() ?? 'V'}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{String(user?.name ?? 'Vendedor')}</p>
                    <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Vendedor{assignedPosName ? ` · ${assignedPosName}` : ''}</p>
                  </div>
                </div>

                {/* Abrir / cerrar turno en la caja del vendedor (modo por turnos) */}
                {workMode === 'shifts' && (
                  myOpenShift ? (
                    <button
                      onClick={() => { setUserMenuOpen(false); openCloseShift(); }}
                      className="flex items-center gap-3 w-full px-4 py-2.5 text-sm transition-colors hover:bg-red-500/10 border-b border-[var(--border-primary)]"
                    >
                      <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-red-500/10 border border-red-500/20 flex-shrink-0">
                        <Square className="w-3.5 h-3.5 text-red-400" />
                      </span>
                      <span className="flex-1 text-left">
                        <span className="block text-[var(--text-primary)] font-medium">Cerrar turno</span>
                        <span className="block text-[11px] text-[var(--text-tertiary)] truncate">
                          Turno abierto en {String(myOpenShift.pos_name ?? 'la caja')}
                          {myShiftSummary ? ` · ${formatNumber(myShiftSummary.sales_count ?? 0, 0)} venta(s)` : ''}
                        </span>
                      </span>
                    </button>
                  ) : (
                    <button
                      onClick={() => { setUserMenuOpen(false); setShowOpenShift(true); }}
                      className="flex items-center gap-3 w-full px-4 py-2.5 text-sm transition-colors hover:bg-green-500/10 border-b border-[var(--border-primary)]"
                    >
                      <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-green-500/10 border border-green-500/20 flex-shrink-0">
                        <Play className="w-3.5 h-3.5 text-green-400" />
                      </span>
                      <span className="flex-1 text-left">
                        <span className="block text-[var(--text-primary)] font-medium">Abrir turno</span>
                        <span className="block text-[11px] text-[var(--text-tertiary)] truncate">
                          {assignedPosName ? `Caja asignada: ${assignedPosName}` : 'Abre un turno para poder cobrar'}
                        </span>
                      </span>
                    </button>
                  )
                )}

                {/* Cambiar contraseña */}
                <button
                  onClick={() => { setUserMenuOpen(false); setShowChangePassword(true); }}
                  className="flex items-center gap-3 w-full px-4 py-2.5 text-sm transition-colors hover:bg-brand-500/10 border-b border-[var(--border-primary)]"
                >
                  <KeyRound className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-secondary)' }} />
                  <span className="text-[var(--text-secondary)]">Cambiar contraseña</span>
                </button>

                {/* Cerrar sesión */}
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-3 w-full px-4 py-2.5 text-sm transition-colors hover:bg-red-500/10"
                >
                  <LogOut className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-secondary)' }} />
                  <span className="text-[var(--text-secondary)]">Cerrar sesión</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── Cuerpo ── */}
      <div className="flex min-h-0 flex-1">
        {/* Columna principal: búsqueda + catálogo */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex-shrink-0 px-4 sm:px-6 pt-4 sm:pt-5">
            <div className="flex items-start gap-3">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-4 w-5 h-5" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
              <label htmlFor="pos-search" className="sr-only">Buscar por código de barras o nombre</label>
              <input
                id="pos-search"
                ref={searchRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                type="text"
                inputMode="search"
                autoComplete="off"
                placeholder="Escanea el código de barras o busca por nombre..."
                className="w-full rounded-xl py-4 pl-12 pr-36 text-base font-medium placeholder:opacity-70 focus:outline-none"
                style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-primary)', borderColor: 'var(--border-primary)' }}
                onFocus={e => (e.currentTarget.style.borderColor = 'var(--brand-500)')}
                onBlur={e => (e.currentTarget.style.borderColor = 'var(--border-primary)')}
              />
              <button
                type="submit"
                className="absolute right-2 flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-medium text-white transition-transform active:scale-95"
              >
                <ScanBarcode className="w-4 h-4" aria-hidden="true" />
                Escanear
              </button>
            </form>
            {/* Teclado numérico en pantalla para venta rápida */}
            <button
              type="button"
              onClick={() => setKeypadOpen(true)}
              className="hidden sm:flex items-center gap-2 rounded-xl px-3.5 py-3.5 text-sm font-medium transition-transform active:scale-95 flex-shrink-0"
              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-primary)' }}
              title="Teclado numérico en pantalla (F2)"
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" />
              <span className="hidden xl:inline">Teclado</span>
            </button>
            {/* Almacén de salida: el catálogo se filtra por este almacén.
                Si el vendedor está asociado a una caja (modo turnos), el
                almacén es fijo: se muestra como información, sin selector. */}
            {posLocked ? (
              <div
                className="hidden md:flex w-52 flex-shrink-0 pt-0.5 items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium truncate"
                style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-primary)' }}
                title={assignedLocationName}
              >
                <Store className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
                <span className="truncate">{assignedLocationName}</span>
              </div>
            ) : (
              <div className="hidden md:block w-52 flex-shrink-0 pt-0.5">
                <SearchableSelect
                  options={locations.map(l => ({ value: String(l.id), label: String(l.name) }))}
                  value={locationId}
                  onChange={v => setLocationId(v)}
                  placeholder="Almacén…"
                  noResultsMessage="Sin almacenes"
                />
              </div>
            )}
            </div>

            <div
              ref={categoriesRef}
              onPointerDown={startCategoryDrag}
              className="flex gap-2.5 overflow-x-auto pb-2 pt-4 [scrollbar-width:none] cursor-grab active:cursor-grabbing touch-pan-x select-none"
            >
              {categories.map(c => {
                const active = c === category;
                return (
                  <button
                    key={c}
                    onClick={() => { if (categorySuppressClickRef.current) return; setCategory(c); }}
                    className={cn(
                      'flex-none rounded-full px-5 py-2.5 text-sm font-medium transition-transform active:scale-95',
                      active ? 'text-white' : ''
                    )}
                    style={
                      active
                        ? { backgroundColor: 'var(--brand-600)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-primary)' }
                    }
                  >
                    {c}
                  </button>
                );
              })}
            </div>

            {/* Atajos de teclado */}
            <div className="hidden xl:flex items-center gap-3 pb-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              <span className="flex items-center gap-1"><Kbd>F1</Kbd> Buscar</span>
              <span className="flex items-center gap-1"><Kbd>F2</Kbd> Teclado</span>
              <span className="flex items-center gap-1"><Kbd>F4</Kbd> Vaciar</span>
              <span className="flex items-center gap-1"><Kbd>F9</Kbd> Cobrar</span>
              <span className="flex items-center gap-1"><Kbd>Esc</Kbd> Limpiar</span>
              <span className="flex items-center gap-1"><Kbd>+ / −</Kbd> Cantidad</span>
              <span className="flex items-center gap-1"><Kbd>2*7501</Kbd> Cantidad por código</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 pb-6 pt-2">
            {filteredProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <Package className="w-12 h-12 mb-3" style={{ color: 'var(--text-tertiary)' }} />
                <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>
                  {query ? `No se encontraron productos para "${query}" en este almacén.` : 'Sin productos disponibles en este almacén.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-4">
                {filteredProducts.map(p => {
                  const avail = getAvailableStock(p);
                  const min = Number(p.min_stock ?? 0);
                  const low = avail > 0 && avail <= min;
                  return (
                    <button
                      key={String(p.id)}
                      onClick={() => addToCart(p)}
                      className="flex flex-col gap-3 rounded-2xl p-3 text-left transition-transform active:scale-[0.97] hover:-translate-y-0.5"
                      style={{ backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border-primary)' }}
                    >
                      <div className="relative">
                        <ProductImage product={p} />
                        {low && (
                          <span className="absolute top-2 right-2 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-yellow-500/90 text-black">
                            Bajo stock
                          </span>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-1">
                        <p className="text-sm font-medium leading-snug line-clamp-2" style={{ color: 'var(--text-primary)' }}>{String(p.name)}</p>
                        <div>
                          {productPriceHtml(p)}
                          <p className="mt-0.5 text-[10px] uppercase tracking-widest truncate" style={{ color: 'var(--text-tertiary)' }}>
                            {String(p.barcode ?? '')}
                          </p>
                          <p className="mt-0.5 text-[10px]" style={{ color: low ? '#e3b341' : 'var(--text-tertiary)' }}>
                            Stock: {formatNumber(avail, 1)}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </main>

        {/* Carrito (escritorio) */}
        <aside
          className="hidden lg:flex w-[360px] xl:w-[400px] flex-col border-l flex-shrink-0"
          style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-primary)' }}
        >
          <div className="flex items-center justify-between border-b px-5 py-4 flex-shrink-0" style={{ borderColor: 'var(--border-primary)' }}>
            <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
              Pedido actual
              {cartCount > 0 && (
                <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full text-white" style={{ backgroundColor: 'var(--brand-600)' }}>
                  {formatNumber(cartCount, 0)}
                </span>
              )}
            </h2>
            {cart.length > 0 && (
              <button
                onClick={emptyCart}
                className="flex items-center gap-1.5 text-sm font-medium transition-colors hover:text-red-400"
                style={{ color: 'var(--text-tertiary)' }}
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Vaciar
              </button>
            )}
          </div>
          {renderCart()}
        </aside>
      </div>

      {/* Botón flotante del carrito (móvil/tablet) */}
      {cartCount > 0 && (
        <button
          onClick={() => setCartOpen(true)}
          className="lg:hidden fixed bottom-5 right-4 z-30 flex items-center gap-2 rounded-full px-5 py-3.5 text-white font-semibold shadow-2xl active:scale-95 transition-transform"
          style={{ backgroundColor: 'var(--brand-600)' }}
        >
          <ShoppingCart className="w-5 h-5" />
          {formatNumber(cartCount, 0)} · {fmtMoney(cartTotal)}
        </button>
      )}

      {/* Carrito en pantalla completa (móvil/tablet) */}
      {cartOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex flex-col" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          <div className="flex items-center justify-between border-b px-4 py-3.5 flex-shrink-0" style={{ borderColor: 'var(--border-primary)' }}>
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>Pedido actual</h2>
            <div className="flex items-center gap-2">
              {cart.length > 0 && (
                <button
                  onClick={emptyCart}
                  className="text-xs font-medium px-2 py-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  Vaciar
                </button>
              )}
              <button onClick={() => setCartOpen(false)} className="p-2 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors" style={{ color: 'var(--text-tertiary)' }} aria-label="Cerrar pedido">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          {/* Almacén de salida en móvil: se elige ANTES de cobrar (el catálogo
              se filtra por él); ya no vive en el modal de cobro */}
          {!posLocked && locations.length > 1 && (
            <div className="px-4 py-2 border-b flex items-center gap-2 flex-shrink-0" style={{ borderColor: 'var(--border-primary)' }}>
              <Store className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
              <div className="flex-1">
                <SearchableSelect
                  options={locations.map(l => ({ value: String(l.id), label: String(l.name) }))}
                  value={locationId}
                  onChange={v => setLocationId(v)}
                  placeholder="Almacén…"
                  noResultsMessage="Sin almacenes"
                />
              </div>
            </div>
          )}
          {renderCart()}
        </div>
      )}

      {/* ── Teclado numérico en pantalla (venta rápida) ── */}
      <Modal open={keypadOpen} onClose={() => setKeypadOpen(false)} title="Venta rápida por teclado" size="sm">
        <div className="space-y-3">
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
            Escribe el <b style={{ color: 'var(--text-primary)' }}>código</b> y pulsa Agregar. Usa{' '}
            <b style={{ color: 'var(--text-primary)' }}>2*75012345</b> para agregar 2 unidades.
          </p>
          <div className="flex items-center gap-2">
            <div className="flex-1 rounded-xl border px-3 py-2.5 text-base font-semibold truncate"
              style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)', color: query ? 'var(--text-primary)' : 'var(--text-tertiary)' }}>
              {query || 'Código…'}
            </div>
            <button
              type="button"
              onClick={() => setQuery(q => q.slice(0, -1))}
              className="p-3 rounded-xl transition-transform active:scale-95 flex-shrink-0"
              style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-primary)' }}
              aria-label="Borrar último carácter"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['1','2','3','4','5','6','7','8','9','×','0','C'].map(k => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  if (k === 'C') setQuery('');
                  else if (k === '×') setQuery(q => (q ? q + '*' : q));
                  else setQuery(q => q + k);
                }}
                className="h-14 rounded-xl text-xl font-semibold transition-transform active:scale-95"
                style={{
                  backgroundColor: k === '×' ? 'var(--brand-600)' : 'var(--bg-secondary)',
                  color: k === '×' ? '#fff' : 'var(--text-primary)',
                  border: '1px solid var(--border-primary)',
                }}
              >
                {k}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => { commitSearch(); }}
            className="btn-primary w-full py-3.5 text-base"
          >
            <ScanBarcode className="w-4 h-4" aria-hidden="true" />
            Agregar
          </button>
        </div>
      </Modal>

      {/* ── Modal de cobro ── */}
      <Modal open={showPay} onClose={() => setShowPay(false)} title="Cobrar pedido" size="xl">
        <div className="space-y-5">
          {/* Encabezado del paso a paso */}
          <div className="flex items-center gap-1.5">
            {[
              { n: 1, label: 'Método' },
              { n: 2, label: 'Moneda' },
              { n: 3, label: 'Recibido' },
              { n: 4, label: 'Resumen' },
            ].map((s, i) => (
              <Fragment key={s.n}>
                {i > 0 && <span className="h-px flex-1 min-w-3" style={{ backgroundColor: payStep > s.n - 1 ? 'var(--brand-600)' : 'var(--border-primary)' }} />}
                <button
                  type="button"
                  onClick={() => (payStep > s.n ? setPayStep(s.n) : requestStep(s.n))}
                  className="flex items-center gap-1.5"
                >
                  <span
                    className={cn(
                      'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-colors',
                      payStep === s.n && 'text-white',
                      payStep > s.n && 'text-white'
                    )}
                    style={
                      payStep >= s.n
                        ? { backgroundColor: 'var(--brand-600)' }
                        : { backgroundColor: 'var(--bg-muted)', color: 'var(--text-tertiary)' }
                    }
                  >
                    {payStep > s.n ? <Check className="w-3.5 h-3.5" /> : s.n}
                  </span>
                  <span
                    className={cn('text-[11px] font-semibold uppercase tracking-wide', payStep === s.n ? '' : payStep > s.n ? 'opacity-80' : 'opacity-60')}
                    style={{ color: payStep >= s.n ? 'var(--brand-600)' : 'var(--text-tertiary)' }}
                  >
                    {s.label}
                  </span>
                </button>
              </Fragment>
            ))}
          </div>

          {/* Total a cobrar: solo desde el paso 3 en adelante, donde se
              declara el efectivo y los montos. Antes del resumen repetía un
              importe que aún no se necesita. */}
          {payStep >= 3 && (
            <div className="rounded-xl border p-3" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }}>
              <p className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>Total a cobrar</p>
              <p className="text-2xl font-bold mt-0.5" style={{ color: 'var(--text-primary)' }}>{fmtMoney(chargeTotal)}</p>
              {isForeignSale && (
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                  {activeCurrency?.usdRate != null && activeCurrency.usdRate !== 1 && `Tasa: 1 USD = ${activeCurrency.usdRate} ${activeCurrency.code} · `}
                  ≈ {formatMoney(cartTotalBase, baseCurrency?.symbol, baseCurrency?.code)} en {baseCurrency?.code ?? ''}
                </p>
              )}
              {/* Equivalencia del total en cada moneda activa */}
              {currencies.filter(c => c.is_base || c.rate > 0).length > 1 && (
                <p className="text-[11px] mt-1" style={{ color: 'var(--text-tertiary)' }}>
                  {activeCurrencies.map(c => `${c.code}: ${formatMoney(totalByCurrency[c.code] ?? 0, c.symbol, c.code)}`).join(' · ')}
                </p>
              )}
            </div>
          )}

          {/* Moneda de pago: tarjetas con el mismo lenguaje visual que el
              método de pago, más aviso de tasa desactualizada. Con crédito se
              cobra en la moneda base: el selector se oculta. En mixto con
              varias monedas se reemplaza por la selección múltiple. */}
          {payStep === 2 && payMethod !== 'credit' && !useMultiCurrencyUI && (
            stepCurrencies.length > 0 ? (
              <div>
                <label className="label">Moneda de pago</label>
                <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {stepCurrencies.map(c => {
                    const value = c.is_base ? '' : c.code;
                    const selected = saleCurrency === value;
                    const desc = c.is_base
                      ? 'Moneda base'
                      : c.code === 'USD'
                        ? 'Referencia (dólar)'
                        : c.rate > 0
                          ? `1 USD = ${c.usdRate ?? '—'} ${c.code}`
                          : '';
                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => changeSaleCurrency(value)}
                        className={cn(
                          'relative rounded-xl border p-3.5 text-left transition-all active:scale-[0.97]',
                          selected ? 'text-white shadow-lg' : 'hover:brightness-105'
                        )}
                        style={
                          selected
                            ? { backgroundColor: 'var(--brand-600)', borderColor: 'var(--brand-600)', boxShadow: '0 10px 20px -8px color-mix(in srgb, var(--brand-500) 50%, transparent)' }
                            : { backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }
                        }
                      >
                        <Coins className={cn('w-6 h-6 mb-2', selected ? 'text-white' : 'text-brand-400')} />
                        <p className={cn('font-semibold text-sm', !selected && 'text-[var(--text-primary)]')}>{c.symbol} {c.code}</p>
                        {desc && (
                          <p className={cn('text-[10px] mt-0.5', selected ? 'text-white/70' : 'text-[var(--text-tertiary)]')}>{desc}</p>
                        )}
                        {/* Física = solo efectivo · Digital = solo transferencia */}
                        <span
                          className={cn(
                            'inline-block mt-1.5 text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded',
                            selected ? 'bg-white/20 text-white' : 'bg-[var(--bg-muted)] text-[var(--text-tertiary)]'
                          )}
                        >
                          {c.currencyType === 'digital' ? 'Digital' : 'Efectivo'}
                        </span>
                        {selected && (
                          <span
                            className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center"
                            style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {isForeignSale && rateIsStale && (
                  <p className="text-[10px] text-yellow-400 mt-1.5">
                    ⚠ Tasa de {activeCurrency?.code} sin actualizar {rateAgeHours != null ? `desde hace ${rateAgeHours} h` : 'recientemente'}. Pídele al dueño que la revise si cambió.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                {payMethod === 'cash'
                  ? 'No hay monedas físicas configuradas: el efectivo se cobra en la moneda base.'
                  : payMethod === 'transfer'
                    ? 'No hay monedas digitales configuradas: crea una moneda con tipo "Digital" en Configuración para cobrar por transferencia.'
                    : 'No hay monedas configuradas.'}
              </p>
            )
          )}
          {/* Mixto multi-moneda: se eligen las monedas del cobro (selección
              múltiple). Disponible con más de una moneda activa y sin crédito
              (el crédito se registra en moneda base). */}
          {payStep === 2 && useMultiCurrencyUI && (
            <div className="rounded-xl border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }}>
              <p className="label mb-0">Monedas del cobro</p>
              <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                Marca en qué monedas se cobra. Cada moneda física se cobra en efectivo y cada digital por transferencia; los montos se declaran en el siguiente paso.
              </p>
              <div className="grid grid-cols-2 xl:grid-cols-3 gap-2">
                {stepCurrencies.map(c => {
                  const value = c.is_base ? '' : c.code;
                  const checked = payParts.some(p => p.currency === value);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => {
                        if (checked) {
                          setPayParts(prev => prev.filter(p => p.currency !== value));
                        } else {
                          // El método de cada moneda lo fija su tipo: físicas →
                          // efectivo, digitales → transferencia.
                          setPayParts(prev => [...prev, { currency: value, method: c.currencyType === 'digital' ? 'transfer' : 'cash', amount: 0 }]);
                        }
                      }}
                      className={cn(
                        'rounded-xl border p-3 text-left transition-all active:scale-[0.97]',
                        checked ? 'text-white shadow-lg' : 'hover:brightness-105'
                      )}
                      style={
                        checked
                          ? { backgroundColor: 'var(--brand-600)', borderColor: 'var(--brand-600)' }
                          : { backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className={cn('font-semibold text-sm truncate', !checked && 'text-[var(--text-primary)]')}>{c.symbol} {c.code}</p>
                          <p className={cn('text-[10px] mt-0.5', checked ? 'text-white/70' : 'text-[var(--text-tertiary)]')}>
                            {c.currencyType === 'digital' ? 'Transferencia' : 'Efectivo'}
                          </p>
                        </div>
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0"
                          style={checked
                            ? { backgroundColor: 'rgba(255,255,255,0.2)', color: '#fff' }
                            : { backgroundColor: 'var(--bg-muted)', color: 'var(--text-tertiary)' }}
                        >
                          {checked ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              {payParts.length === 0 && (
                <p className="text-[10px] text-yellow-400">Marca al menos una moneda para continuar.</p>
              )}
            </div>
          )}
          {/* Oferta/crédito: total a cobrar editable (paso 3 del asistente).
              En crédito solo dueño y administrador (isNegotiatedSale). */}
          {payStep === 3 && isNegotiatedSale && (
            <div className="rounded-xl border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }}>
              <div className="flex items-center justify-between">
                <p className="label mb-0">{isOfferSale ? 'Total a cobrar (oferta)' : 'Total a cobrar (crédito)'}</p>
                <button
                  type="button"
                  onClick={() => setOfferTotal(cartTotal)}
                  className="text-xs font-medium px-2.5 py-1.5 rounded-lg text-white transition-transform active:scale-95"
                  style={{ backgroundColor: 'var(--brand-600)' }}
                >
                  Precio de lista
                </button>
              </div>
              <input
                type="number"
                min="0"
                step="0.01"
                className="input text-2xl font-bold text-center"
                placeholder="0.00"
                value={offerTotal || ''}
                onChange={e => setOfferTotal(parseFloat(e.target.value) || 0)}
              />
              <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                Precio de lista {fmtMoney(cartTotal)}
                {Math.abs(offerActual - cartTotal) > 0.005
                  ? ` · ${offerActual < cartTotal ? 'descuento' : 'recargo'} de ${fmtMoney(Math.abs(offerActual - cartTotal))}`
                  : ''}
                {Math.abs(offerActual - offerTotal) > 0.005 ? ` · se registrará ${fmtMoney(offerActual)}` : ''}
              </p>
              {!(chargeTotal > 0) && (
                <p className="text-[10px] text-yellow-400">Ingresa un total mayor que 0 para continuar.</p>
              )}
            </div>
          )}
          {/* Montos por moneda: se declaran en el paso de efectivo/montos. */}
          {payStep === 3 && multiCurrency && (
            <div className="rounded-xl border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }}>
              <p className="label mb-0">Monto por moneda</p>
              <div className="space-y-2">
                {payParts.map((part, idx) => {
                    const remainCur = partialPartRemain(idx);
                    const partCur = currencies.find(c => c.code === part.currency) ?? baseCurrency ?? null;
                    return (
                      <div key={idx} className="rounded-lg border p-2.5 space-y-2" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-primary)' }}>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>Parte {idx + 1}</span>
                          <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {partCur?.symbol ? `${partCur.symbol} ` : ''}{part.currency || baseCurrency?.code || '—'}
                          </span>
                          <span className={cn(
                            'ml-auto text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded',
                            part.method === 'transfer'
                              ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                              : 'bg-[var(--bg-muted)] text-[var(--text-tertiary)] border border-[var(--border-primary)]'
                          )}>
                            {part.method === 'cash' ? 'Efectivo' : 'Transferencia'}
                          </span>
                          {payParts.length > 1 && (
                            <button type="button" onClick={() => setPayParts(prev => prev.filter((_, i) => i !== idx))} className="p-1 rounded-md" style={{ color: 'var(--text-tertiary)' }} aria-label="Quitar parte">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              min="0"
                              step="0.05"
                              className="input text-lg font-semibold"
                              placeholder="0.00"
                              value={part.amount || ''}
                              onChange={e => setPayParts(prev => prev.map((p, i) => i === idx ? { ...p, amount: parseFloat(e.target.value) || 0 } : p))}
                            />
                            {remainCur > 0 && (
                              <button
                                type="button"
                                onClick={() => setPayParts(prev => prev.map((p, i) => i === idx ? { ...p, amount: remainCur } : p))}
                                className="text-[11px] font-medium px-3 rounded-lg text-white whitespace-nowrap"
                                style={{ backgroundColor: 'var(--brand-600)' }}
                              >
                                Resto
                              </button>
                            )}
                          </div>
                          {part.amount > 0 && (
                            <p className="text-[10px] mt-1" style={{ color: 'var(--text-tertiary)' }}>
                              ≈ {formatMoney(partBaseAmount(part), baseCurrency?.symbol, baseCurrency?.code)} en {baseCurrency?.code ?? 'base'}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {payParts.length < Math.max(2, Math.min(activeCurrencies.length, 6)) && (
                    <button
                      type="button"
                      onClick={() => {
                        // La nueva parte arranca con la primera moneda aún sin usar.
                        const used = new Set(payParts.map(p => p.currency));
                        const next = stepCurrencies.find(c => !used.has(c.is_base ? '' : c.code));
                        const v = next ? (next.is_base ? '' : next.code) : (stepCurrencies[0] ? (stepCurrencies[0].is_base ? '' : stepCurrencies[0].code) : '');
                        const cur = activeCurrencies.find(c => (c.is_base ? '' : c.code) === v);
                        setPayParts(prev => [...prev, { currency: v, method: cur?.currencyType === 'digital' ? 'transfer' : 'cash', amount: 0 }]);
                      }}
                      className="w-full rounded-lg border border-dashed py-2 text-xs font-medium flex items-center justify-center gap-1.5"
                      style={{ borderColor: 'var(--border-secondary)', color: 'var(--text-secondary)' }}
                    >
                      <Plus className="w-3.5 h-3.5" /> Agregar otra moneda
                    </button>
                  )}
                  <p className={cn('text-[11px] font-medium', partialCovers || isOfferPartial ? 'text-green-400' : 'text-yellow-400')}>
                    {partialCovers
                      ? `✓ Cubre el total (${formatMoney(partialCoveredBase, baseCurrency?.symbol, baseCurrency?.code)})`
                      : isOfferSale
                        ? `Oferta parcial: se cobra ahora ${formatMoney(partialCoveredBase, baseCurrency?.symbol, baseCurrency?.code)} y quedan ${formatMoney(Math.max(0, partialRemainBase), baseCurrency?.symbol, baseCurrency?.code)} como deuda${customerId ? '' : ' (elige un cliente)'}`
                        : `Falta cubrir ≈ ${formatMoney(Math.max(0, partialRemainBase), baseCurrency?.symbol, baseCurrency?.code)}`}
                  </p>
              </div>
            </div>
          )}

          {/* Oferta: cliente para el cobro parcial. Si el cliente paga solo
              una parte, el resto queda como deuda suya: por eso el cliente es
              obligatorio en ese caso (opcional si cubre toda la oferta). */}
          {payStep === 3 && isOfferSale && (
            <div>
              <label className="label">Cliente {isOfferPartial ? '*' : ''}</label>
              <SearchableSelect
                options={customers.map(c => ({
                  value: String(c.id),
                  label: String(c.name),
                  sublabel: Number(c.balance) > 0 ? `Debe ${formatCurrency(Number(c.balance))}` : undefined,
                }))}
                value={customerId}
                onChange={v => setCustomerId(v)}
                placeholder="Selecciona el cliente…"
                noResultsMessage="Sin clientes"
              />
              <p className="text-[10px] mt-1" style={{ color: 'var(--text-tertiary)' }}>
                {isOfferPartial
                  ? `El cobro parcial deja ${formatMoney(Math.max(0, partialRemainBase), baseCurrency?.symbol, baseCurrency?.code)} como deuda del cliente.`
                  : 'Opcional: necesaria si vas a cobrar solo una parte de la oferta.'}
              </p>
            </div>
          )}

          {payMethod === 'credit' && (
            <p className="text-[10px] text-[var(--text-tertiary)]">El crédito se registra en la moneda base ({baseCurrency?.code ?? '—'}) y queda como deuda del cliente.</p>
          )}

          {workMode === 'shifts' && (
            <div>
              <label className="label">Caja (punto de venta)</label>
              {posLocked ? (
                <div
                  className="flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium truncate"
                  style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-primary)', color: 'var(--text-primary)' }}
                  title={assignedPosName}
                >
                  <Store className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
                  <span className="truncate">{assignedPosName}</span>
                </div>
              ) : (
                <SearchableSelect
                  options={posOptions.map(p => ({
                    value: String(p.id),
                    label: String(p.name),
                    sublabel: hasOpenShift(String(p.id))
                      ? (p.location_name ? `Turno abierto · ${String(p.location_name)}` : 'Turno abierto')
                      : (p.location_name ? String(p.location_name) : undefined),
                  }))}
                  value={posId}
                  onChange={setPosId}
                  placeholder="Selecciona la caja…"
                  noResultsMessage="No hay cajas creadas"
                />
              )}
              {workMode === 'shifts' && !canCharge && (
                <p className="text-[10px] text-yellow-400 mt-1">Esta caja no tiene un turno de ventas abierto. Abre un turno para poder cobrar.</p>
              )}
            </div>
          )}

          {/* ── PASO 1: método de pago ── */}
          {payStep === 1 && (
          <div>
            <label className="label">Método de pago</label>
            <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5">
              {PAY_METHODS.filter(m => (m.id !== 'credit' || canUseCredit) && (m.id !== 'oferta' || canUseOffer)).map(m => (
                <button
                  key={m.id}
                  onClick={() => {
                    setPayMethod(m.id);
                    setCashReceived(0); setAmountTransfer(0); setTransferPhone(''); setTransferRef('');
                    // El crédito se registra siempre en la moneda base y no admite varias monedas
                    if (m.id === 'credit') { setSaleCurrency(''); setMultiCurrency(false); setPayParts([]); }
                    else if (m.id === 'oferta') {
                      // Oferta: cobro en varias monedas (mismo desglose que el
                      // mixto multi-moneda) con total negociado editable en el
                      // paso 3. Con una sola moneda activa queda una única parte.
                      setOfferTotal(cartTotal);
                      togglePartialPay(true);
                    }
                    else if (m.id === 'mixed' && stepCurrencies.length > 1) {
                      // Mixto con varias monedas activas: se cobra en varias
                      // monedas (una parte por moneda, sin toggle manual).
                      togglePartialPay(true);
                    } else {
                      togglePartialPay(false);
                      // Métodos sin precio negociado: descarta el total negociado.
                      setOfferTotal(0);
                      // El método restringe las monedas: efectivo → físicas,
                      // transferencia → digitales, mixto → ambas. Si la moneda
                      // elegida deja de ser válida, cae a la primera válida.
                      const allowed = currenciesForMethod(m.id);
                      const values = allowed.map(c => (c.is_base ? '' : c.code));
                      if (!values.includes(saleCurrency)) {
                        setSaleCurrency(allowed[0] ? (allowed[0].is_base ? '' : allowed[0].code) : '');
                      }
                    }
                  }}
                  className={cn(
                    'rounded-xl border p-3.5 text-left transition-all active:scale-[0.97]',
                    payMethod === m.id ? 'text-white shadow-lg' : 'hover:brightness-105'
                  )}
                  style={
                    payMethod === m.id
                      ? { backgroundColor: 'var(--brand-600)', borderColor: 'var(--brand-600)', boxShadow: '0 10px 20px -8px color-mix(in srgb, var(--brand-500) 50%, transparent)' }
                      : { backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }
                  }
                >
                  <m.icon className={cn('w-6 h-6 mb-2', payMethod === m.id ? 'text-white' : 'text-brand-400')} />
                  <p className={cn('font-semibold text-sm', payMethod !== m.id && 'text-[var(--text-primary)]')}>{m.label}</p>
                  <p className={cn('text-[10px] mt-0.5', payMethod === m.id ? 'text-white/70' : 'text-[var(--text-tertiary)]')}>
                    {isForeignSale && PAY_METHOD_DESC_FOREIGN[m.id] ? PAY_METHOD_DESC_FOREIGN[m.id] : m.desc}
                  </p>
                  {/* Número del paso al que lleva este método */}
                  <span
                    className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold"
                    style={
                      payMethod === m.id
                        ? { backgroundColor: 'rgba(255,255,255,0.2)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-muted)', color: 'var(--text-tertiary)' }
                    }
                  >
                    {m.step}
                  </span>
                </button>
              ))}
            </div>
          </div>
          )}

          {/* Cliente (obligatorio para la venta a crédito, solo dueño/admin) */}
          {payStep === 2 && canUseCredit && payMethod === 'credit' && (
            <div>
              <label className="label">Cliente *</label>
              <SearchableSelect
                options={customers.map(c => ({
                  value: String(c.id),
                  label: String(c.name),
                  sublabel: Number(c.balance) > 0 ? `Debe ${formatCurrency(Number(c.balance))}` : undefined,
                }))}
                value={customerId}
                onChange={v => setCustomerId(v)}
                placeholder="Selecciona el cliente…"
                noResultsMessage="Sin clientes"
              />
              <p className="text-[10px] mt-1" style={{ color: 'var(--text-tertiary)' }}>
                La venta queda como deuda y suma al saldo del cliente.
              </p>
            </div>
          )}

          {/* Efectivo recibido + cambio (cobro en una sola moneda) */}
              {payStep === 3 && !multiCurrency && (payMethod === 'cash' || payMethod === 'mixed') && (
                <div className="rounded-xl border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }}>
                  <div className="flex items-center justify-between">
                    <label className="label mb-0">{currencyPaymentLabel(payMethod === 'cash' ? saleCurrency : null, currencies)} recibido</label>
                <button
                  onClick={() => setCashReceived(payMethod === 'cash' ? cartTotal : cashDue)}
                  className="text-xs font-medium px-2.5 py-1.5 rounded-lg text-white transition-transform active:scale-95"
                  style={{ backgroundColor: 'var(--brand-600)' }}
                >
                  Exacto
                </button>
              </div>
              <input
                type="number"
                min="0"
                step="1"
                className="input text-2xl font-bold text-center"
                placeholder="0.00"
                value={cashReceived || ''}
                onChange={e => setCashReceived(parseFloat(e.target.value) || 0)}
              />
              {/* Atajos de monto recibido: en base, billetes locales; en moneda
                  extranjera, montos equivalentes a cantidades redondas de base */}
              <div className="flex flex-wrap gap-2">
                {(() => {
                  const rate = isForeignSale && activeCurrency ? activeCurrency.rate : 0;
                  const denoms: number[] = !rate
                    ? [100, 200, 500, 1000, 2000]
                    : [1, 5, 10, 20, 50, 100].map(v => Math.max(1, Math.round((v / rate) * 100) / 100)).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b).slice(0, 6);
                  return denoms.map(d => (
                    <button
                      key={d}
                      onClick={() => setCashReceived(v => Math.round(((v || 0) + d) * 100) / 100)}
                      className="px-3.5 py-2 rounded-lg text-sm font-semibold transition-transform active:scale-95"
                      style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-primary)' }}
                    >
                      +{fmtMoney(d)}
                    </button>
                  ));
                })()}
              </div>
              {/* Alerta desde que se entra al paso: en mixto, en cuanto se
                  registra la transferencia ya se sabe cuánto efectivo falta. */}
              {(cashReceived > 0 || insufficientCash) && (
                <p className={cn('text-sm font-semibold flex items-center gap-1.5', change >= 0 ? 'text-green-400' : 'text-red-400')}>
                  {change >= 0 ? <>Cambio: {fmtMoney(change)}</> : <>Faltan: {fmtMoney(-change)}</>}
                </p>
              )}
            </div>
          )}

          {/* Mixto: monto por transferencia. Misma tarjeta que "Efectivo
              recibido": contenedor redondeado con borde, etiqueta en la
              cabecera y monto grande centrado. */}
          {payStep === 3 && !multiCurrency && payMethod === 'mixed' && (
            <div className="rounded-xl border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }}>
              <div className="flex items-center justify-between">
                <label className="label mb-0">Monto por transferencia</label>
              </div>
              <input
                type="number"
                min="0"
                step="1"
                className="input text-2xl font-bold text-center"
                placeholder="0.00"
                value={amountTransfer || ''}
                onChange={e => setAmountTransfer(parseFloat(e.target.value) || 0)}
              />
              {amountTransfer > 0 && amountTransfer < cartTotal && (
                <p className="text-sm font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                  El resto ({fmtMoney(cartTotal - amountTransfer)}) se cobra en efectivo.
                </p>
              )}
              {amountTransfer >= cartTotal && (
                <p className="text-sm font-semibold text-yellow-400">⚠ La transferencia no puede cubrir más del total.</p>
              )}
            </div>
          )}

          {payStep === 3 && !multiCurrency && payMethod === 'transfer' && (
            <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Se cobrará el total ({fmtMoney(cartTotal)}) por transferencia bancaria. El teléfono celular del cliente es opcional.
            </div>
          )}          {/* Datos de la transferencia */}
          {/* Datos de la transferencia: solo cuando el cobro incluye una
              transferencia (método transferencia, mixto de una sola moneda o
              alguna moneda digital entre las escogidas en el cobro
              multi-moneda). Con solo monedas físicas escogidas no aparece. */}
          {payStep === 3 && (payMethod === 'transfer' || (!multiCurrency && payMethod === 'mixed') || (multiCurrency && payParts.some(p => p.method === 'transfer'))) && (
            <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }}>
              <p className="label mb-3">Datos de la transferencia</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">Teléfono celular del cliente (opcional)</label>
                <div className="relative">
                    {transferPhone.trim() ? (
                      transferPhoneValid ? (
                        <CheckCircle className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-green-400" />
                      ) : (
                        <PhoneOff className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400" />
                      )
                    ) : (
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-tertiary)]" />
                    )}
                    <input
                      type="tel"
                      inputMode="tel"
                      className={`input pl-10 ${transferPhone.trim() ? (transferPhoneValid ? 'border-green-500/50 focus:border-green-500' : 'border-amber-500/50 focus:border-amber-500') : ''}`}
                      placeholder="Ej: +53 55280263"
                      value={transferPhone}
                      maxLength={20}
                      onChange={e => setTransferPhone(e.target.value)}
                    />
                  </div>
                  {transferPhone.trim() && (
                    <p className={`text-[10px] mt-1 ${transferPhoneValid ? 'text-green-400' : 'text-amber-400'}`}>
                      {transferPhoneValid ? 'Teléfono válido' : 'Formato inválido. Ejemplo: +53 55280263'}
                    </p>
                  )}
                </div>
                <div>
                  <label className="label">ID de pago</label>
                  <input
                    className="input font-mono uppercase"
                    placeholder="Ej: BHD1234567890"
                    value={transferRef}
                    maxLength={13}
                    onChange={e => setTransferRef(e.target.value.replace(/[^A-Za-z0-9]/g, ''))}
                  />
                  <p className="text-[10px] mt-1" style={{ color: 'var(--text-tertiary)' }}>
                    Solo letras y números, máximo 13 caracteres.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ── PASO 4: resumen ── */}
          {payStep === 4 && (
            <div className="rounded-xl border p-4 space-y-2.5" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-primary)' }}>
              <p className="label mb-0">Resumen del cobro</p>
              <div className="flex items-center justify-between text-sm">
                <span style={{ color: 'var(--text-tertiary)' }}>Método de pago</span>
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {multiCurrency ? (isOfferSale ? 'Oferta · varias monedas' : 'Mixto · varias monedas') : (PAY_METHODS.find(m => m.id === payMethod)?.label ?? '—')}
                  {!multiCurrency && isForeignSale && payMethod !== 'credit' ? ` · ${activeCurrency?.code}` : ''}
                </span>
              </div>
              {multiCurrency && (
                <div className="space-y-1.5 pt-0.5">
                  {payParts.filter(p => p.amount > 0).map((p, i) => {
                    const cur = currencies.find(c => c.code === p.currency) ?? baseCurrency ?? null;
                    return (
                      <div key={i} className="flex items-center justify-between text-sm">
                        <span style={{ color: 'var(--text-tertiary)' }}>
                          {cur?.symbol ? `${cur.symbol} ` : ''}{cur?.code ?? baseCurrency?.code ?? '—'} · {p.method === 'cash' ? 'Efectivo' : 'Transferencia'}
                        </span>
                        <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          {formatMoney(p.amount, cur?.symbol, cur?.code)}
                        </span>
                      </div>
                    );
                  })}
                  {isOfferSale && (
                    isOfferPartial ? (
                      <p className="text-[10px] text-green-400">
                        ✓ Oferta parcial: se cobra {formatMoney(partialCoveredBase, baseCurrency?.symbol, baseCurrency?.code)} de {formatMoney(cartTotalBase, baseCurrency?.symbol, baseCurrency?.code)} y quedan {formatMoney(Math.max(0, partialRemainBase), baseCurrency?.symbol, baseCurrency?.code)} como deuda del cliente.
                      </p>
                    ) : (
                      <p className="text-[10px] text-green-400">✓ Oferta: total negociado aplicado.</p>
                    )
                  )}
                  <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>Se imprimirá un comprobante por moneda.</p>
                </div>
              )}
              {isForeignSale && payMethod !== 'credit' && activeCurrency?.usdRate != null && activeCurrency.usdRate !== 1 && (
                <div className="flex items-center justify-between text-sm">
                  <span style={{ color: 'var(--text-tertiary)' }}>Tasa aplicada</span>
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>1 USD = {activeCurrency?.usdRate} {activeCurrency?.code}</span>
                </div>
              )}
              {(payMethod === 'cash' || payMethod === 'mixed') && cashReceived > 0 && (
                <div className="flex items-center justify-between text-sm">
                  <span style={{ color: 'var(--text-tertiary)' }}>Efectivo recibido</span>
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{fmtMoney(cashReceived)}</span>
                </div>
              )}
              {payMethod === 'mixed' && amountTransfer > 0 && (
                <div className="flex items-center justify-between text-sm">
                  <span style={{ color: 'var(--text-tertiary)' }}>Por transferencia</span>
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{fmtMoney(amountTransfer)}</span>
                </div>
              )}
              {canUseCredit && payMethod === 'credit' && customerId && (
                <div className="flex items-center justify-between text-sm">
                  <span style={{ color: 'var(--text-tertiary)' }}>Cliente</span>
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    {String(customers.find(c => String(c.id) === customerId)?.name ?? '—')}
                  </span>
                </div>
              )}
              {isNegotiatedSale && Math.abs(offerActual - cartTotal) > 0.005 && (
                <div className="flex items-center justify-between text-sm">
                  <span style={{ color: 'var(--text-tertiary)' }}>{offerActual < cartTotal ? 'Descuento' : 'Recargo'} {isOfferSale ? 'de oferta' : 'a crédito'}</span>
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{fmtMoney(Math.abs(offerActual - cartTotal))}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm pt-1.5 border-t" style={{ borderColor: 'var(--border-primary)' }}>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>Total</span>
                <span className="font-bold" style={{ color: 'var(--text-primary)' }}>{fmtMoney(chargeTotal)}</span>
              </div>
              {(payMethod === 'cash' || payMethod === 'mixed') && (cashReceived > 0 || insufficientCash) && (
                <p className={cn('text-sm font-semibold', change >= 0 ? 'text-green-400' : 'text-red-400')}>
                  {change >= 0 ? `Cambio: ${fmtMoney(change)}` : `Faltan: ${fmtMoney(-change)}`}
                </p>
              )}
              {canCharge && !hasStockIssues() && !insufficientCash && !(isOfferPartial && !customerId) && !partialOverpay && (
                <p className="text-[11px] text-green-400">✓ Todo listo para registrar la venta</p>
              )}
            </div>
          )}

          {/* Fecha de venta (solo usuarios autorizados, en el paso final) */}
          {payStep === 4 && canChangeDate && (
            <div>
              <label className="label">Fecha de venta</label>
              <input
                type="date"
                className="input"
                value={saleDate || todayLocal}
                onChange={e => {
                  // Editar segmento a segmento emite valores transitorios vacíos;
                  // solo se confirma una fecha completa para no devolver el valor
                  // a “hoy” (y borrar el día tecleado) a mitad de la edición.
                  if (!e.target.value) return;
                  setSaleDate(e.target.value === todayLocal ? '' : e.target.value);
                }}
                max={todayLocal}
              />
              <p className="text-[10px] mt-1" style={{ color: 'var(--text-tertiary)' }}>
                {saleDate ? `Venta registrada el ${saleDate}` : `Hoy, ${todayLocal} (por defecto)`}
              </p>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            {payStep > 1 ? (
              <button onClick={() => setPayStep(payStep - 1)} className="btn-secondary flex-1 py-3.5 text-base flex items-center justify-center gap-1">
                <ChevronLeft className="w-5 h-5" /> Atrás
              </button>
            ) : (
              <button onClick={closePayModal} className="btn-secondary flex-1 py-3.5 text-base">Volver</button>
            )}
            {payStep < 4 ? (
              <button
                onClick={() => requestStep(payStep + 1)}
                className="btn-primary flex-1 py-3.5 text-base flex items-center justify-center gap-1"
              >
                Continuar <ChevronRight className="w-5 h-5" />
              </button>
            ) : (
              <button
                onClick={handleConfirm}
                disabled={saving || cart.length === 0 || hasStockIssues() || !canCharge || insufficientCash || partialOverpay || (isOfferPartial && !customerId)}
                className="btn-primary flex-1 py-3.5 text-base disabled:opacity-50"
              >
                {saving ? 'Registrando...' : `Confirmar — ${fmtMoney(chargeTotal)}`}
              </button>
            )}
          </div>
        </div>
      </Modal>

      {/* ── Modal: Abrir turno (caja del vendedor) ── */}
      <OpenShiftModal
        open={showOpenShift}
        pos={posOptions}
        openPosIds={openPosIds}
        onClose={() => setShowOpenShift(false)}
        onOpened={refreshPos}
        preferredPosId={assignedPosId ?? undefined}
      />

      {/* ── Modal: Cerrar turno (arqueo de caja) ── */}
      <Modal open={showCloseShift} onClose={() => setShowCloseShift(false)} title="Cerrar turno — arqueo de caja">
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            Cuenta el efectivo en caja y regístralo. El sistema calculará el efectivo esperado según los
            movimientos del turno y la diferencia.
          </p>
          <div className="bg-[var(--bg-primary)] border border-[var(--border-primary)] rounded-xl p-3 grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-[var(--text-tertiary)]">Caja</p>
              <p className="font-medium text-[var(--text-primary)] truncate">{String(closeShift?.pos_name ?? '—')}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-tertiary)]">Fondo inicial</p>
              <p className="font-medium text-[var(--text-primary)]">{formatCurrency(Number(closeShift?.opening_cash ?? 0))}</p>
            </div>
            <div className="col-span-2">
              <p className="text-xs text-[var(--text-tertiary)]">Abierto desde</p>
              <p className="font-medium text-[var(--text-primary)] truncate">{closeShift?.opened_at ? formatDateTime(String(closeShift.opened_at)) : '—'}</p>
            </div>
          </div>
          {(() => {
            // ── Arqueo por moneda ────────────────────────────
            // Igual que en /dashboard/turnos: cada moneda con efectivo
            // esperado (> 0) se declara aparte. Con varias monedas, el total
            // en base se recalcula con las tasas congeladas (no se captura).
            const baseCode = myCloseBaseCode;
            const countable = myCloseCountable;
            const declaredAmount = (code: string) => parseFloat(closeForm.closingByCurrency[code] ?? '') || 0;
            const declaredTotal = countable.reduce((a, c) => a + declaredAmount(c.code) * (c.rate > 0 ? c.rate : 1), 0);
            const diffTotal = declaredTotal - Number(myShiftSummary?.expected_cash ?? 0);
            const setAmount = (code: string, value: string) =>
              setCloseForm(f => ({ ...f, closingByCurrency: { ...f.closingByCurrency, [code]: value } }));

            // Con una sola moneda el total en base ya la cubre: se captura
            // en el campo de total (comportamiento previo). El desglose por
            // moneda se pide cuando hay DOS o más monedas en caja.
            if (countable.length <= 1) return null;

            return (
              <div className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-primary)] p-3 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wide">Efectivo contado por moneda *</p>
                  <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
                    Declara cuánto hay de cada moneda física con la que se cobró en efectivo (según la tasa del turno).
                  </p>
                </div>
                {countable.length > 1 && (
                  <div className="text-xs flex items-center justify-between gap-2">
                    <span className="text-[var(--text-tertiary)]">Esperado: {formatMoney(Number(myShiftSummary?.expected_cash ?? 0), undefined, baseCode || undefined)}</span>
                    <span className={cn('font-semibold', Math.abs(diffTotal) < 0.005 ? 'text-green-400' : diffTotal >= 0 ? 'text-yellow-400' : 'text-red-400')}>
                      Declarado: {formatMoney(declaredTotal, undefined, baseCode || undefined)} · Dif: {diffTotal > 0 ? '+' : ''}{formatMoney(diffTotal, undefined, baseCode || undefined)}
                    </span>
                  </div>
                )}
                <div className="space-y-2">
                  {countable.map(c => {
                    const rate = c.rate > 0 ? c.rate : 1;
                    const isBase = c.code === baseCode;
                    return (
                      <div key={c.code}>
                        <div className="flex items-center gap-2">
                          <span className="w-16 shrink-0 text-sm font-semibold text-[var(--text-primary)]">{c.code}</span>
                          <div className="relative flex-1">
                            <Banknote className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-tertiary)]" />
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              className="input pl-9"
                              placeholder="0"
                              value={closeForm.closingByCurrency[c.code] ?? ''}
                              onChange={e => setAmount(c.code, e.target.value)}
                            />
                          </div>
                        </div>
                        <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
                          Esperado: {formatMoney(c.amount, undefined, c.code)}
                          {!isBase && <> · ≈ {formatMoney(c.amount * rate, undefined, baseCode || undefined)} en {baseCode || 'base'}</>}
                        </p>
                      </div>
                    );
                  })}
                </div>
                {(() => {
                  const missing = countable.filter(c => !closeForm.closingByCurrency[c.code]?.trim());
                  if (missing.length === 0) return null;
                  return (
                    <p className="text-[10px] text-yellow-400">
                      Falta declarar: {missing.map(c => c.code).join(', ')}
                    </p>
                  );
                })()}
              </div>
            );
          })()}
          {!multiCurrencyClose && (
            <div>
              <label className="label">Efectivo contado en caja *</label>
              <div className="relative">
                <Banknote className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-tertiary)]" />
                <input type="number" min="0" step="1" className="input pl-9"
                  value={closeForm.closing_cash || ''}
                  onChange={e => setCloseForm(f => ({ ...f, closing_cash: parseFloat(e.target.value) || 0 }))}
                />
              </div>
            </div>
          )}
          <div>
            <label className="label">Nota (opcional)</label>
            <input type="text" className="input" placeholder="Ej: Turno cerrado sin novedades"
              value={closeForm.notes}
              onChange={e => setCloseForm(f => ({ ...f, notes: e.target.value }))}
            />
          </div>
          <div className="flex flex-col xs:flex-row gap-2 justify-end pt-2">
            <button onClick={() => setShowCloseShift(false)} className="btn-secondary flex-1 xs:flex-none">Cancelar</button>
            <button onClick={handleCloseShift} disabled={shiftBusy || !closeFormValid} className="btn-primary flex-1 xs:flex-none disabled:opacity-50">
              {shiftBusy ? 'Cerrando...' : 'Cerrar turno'}
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Modal: Cambiar mi contraseña ── */}
      <ChangePasswordModal
        open={showChangePassword}
        onClose={() => setShowChangePassword(false)}
        mode="self"
      />

      {/* ── Pantalla de éxito ── */}
      {lastSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ backgroundColor: 'color-mix(in srgb, var(--bg-primary) 92%, transparent)' }}>
          <div className="w-full max-w-md rounded-2xl border p-8 text-center shadow-2xl" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-primary)', animation: 'slide-down 200ms cubic-bezier(0.16, 1, 0.3, 1)' }}>
            <div className="mx-auto w-20 h-20 rounded-full flex items-center justify-center mb-5 bg-green-500/10 border border-green-500/30">
              <CheckCircle className="w-11 h-11 text-green-400" />
            </div>
            <h2 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>¡Venta registrada!</h2>
            <p className="text-sm mt-1" style={{ color: 'var(--text-tertiary)' }}>
              Ticket {lastSale.id ? `#${lastSale.id.slice(0, 8).toUpperCase()}` : ''} · {lastSale.partial ? (lastSale.method === 'oferta' ? 'Oferta · varias monedas' : 'Mixto · varias monedas') : (PAY_METHODS.find(m => m.id === lastSale.method)?.label)}
            </p>
            <div className="my-6 space-y-2">
              {/* Desglose de los pagos registrados */}
              {(lastSale.payments?.length ?? 0) > 0 && lastSale.payments!.map((p, i) => {
                const cur = currencies.find(c => c.code === p.currency);
                const lbl = p.method === 'transfer' ? 'Transferencia' : p.method === 'credit' ? 'Crédito' : p.method === 'mixed' ? 'Mixto' : p.method === 'oferta' ? 'Oferta' : 'Efectivo';
                return (
                  <div key={i} className="flex justify-between text-sm">
                    <span style={{ color: 'var(--text-tertiary)' }}>{lbl} · {cur?.code ?? p.currency ?? baseCurrency?.code ?? '—'}</span>
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {formatMoney(p.amount, cur?.symbol ?? p.symbol, cur?.code ?? p.currency)}
                    </span>
                  </div>
                );
              })}
              <div className="flex justify-between text-sm" style={{ color: 'var(--text-secondary)' }}>
                <span>Total</span>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {formatMoney(lastSale.total, lastSale.currency?.symbol ?? baseCurrency?.symbol, lastSale.currency?.code ?? baseCurrency?.code)}
                  {lastSale.currency && <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand-500/10 text-brand-400 border border-brand-500/20">{lastSale.currency.code}</span>}
                </span>
              </div>
              {lastSale.currency && lastSale.currency.usdRate != null && lastSale.currency.usdRate > 0 && lastSale.currency.usdRate !== 1 && (
                <div className="flex justify-between text-sm">
                  <span style={{ color: 'var(--text-tertiary)' }}>Tasa</span>
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>1 USD = {lastSale.currency.usdRate} {lastSale.currency.code}</span>
                </div>
              )}
              {lastSale.change > 0 && (
                <div className="flex justify-between text-sm">
                  <span>Cambio</span>
                  <span className="font-bold text-green-400">
                    {formatMoney(lastSale.change, lastSale.currency?.symbol ?? baseCurrency?.symbol, lastSale.currency?.code ?? baseCurrency?.code)}
                  </span>
                </div>
              )}
            </div>
            <div className="space-y-2.5">
              <button
                onClick={() => { resetSale(); setLastSale(null); searchRef.current?.focus(); }}
                className="btn-primary w-full py-4 text-base"
              >
                <Receipt className="w-5 h-5" />
                Nueva venta
              </button>
              <Link href="/dashboard/ventas" className="btn-secondary w-full py-4 text-base">
                <History className="w-5 h-5" />
                Ver historial
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

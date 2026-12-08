'use client';
import { useEffect, useState, useCallback } from 'react';
import { formatCurrency, formatMoney, formatNumber, cn } from '@/lib/utils';
import { AreaChart, Area, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { BarChart3, TrendingUp, TrendingDown, Package, Users, Download, RefreshCw, Warehouse, Calendar, Landmark, FileDown, Filter, Clock3 } from 'lucide-react';
import SearchableSelect from '@/components/ui/SearchableSelect';
import InfoTooltip from '@/components/ui/Tooltip';
import { exportToCSV, exportToXLSX } from '@/lib/export';
import { useWorkMode } from '@/lib/stores/settings-store';
import { api, apiFetch } from '@/lib/api-client';
import { toast } from '@/components/ui/toaster';

function exportCSV(data: R[], filename: string) { exportToCSV(data as Record<string, unknown>[], filename); }

type TabKey = 'ventas'|'top'|'dia'|'rentabilidad'|'precios'|'reabastecimiento'|'cuentas'|'vencimientos'|'transferencias';
type R = Record<string,unknown>;

const tabs: { key: TabKey; label: string; icon: React.ElementType }[] = [
  { key:'ventas', label:'Ventas', icon:TrendingUp },
  { key:'top', label:'Más vendidos', icon:BarChart3 },
  { key:'dia', label:'Vendidos hoy', icon:Package },
  { key:'rentabilidad', label:'Rentabilidad', icon:BarChart3 },
  { key:'transferencias', label:'Transferencias', icon:Landmark },
  { key:'precios', label:'Variación Precios', icon:TrendingDown },
  { key:'reabastecimiento', label:'Reabastecimiento', icon:Package },
  { key:'vencimientos', label:'Vencimientos', icon:Calendar },
  { key:'cuentas', label:'Cuentas', icon:Users },
];

const Tip = ({ active, payload, label }: { active?:boolean; payload?:{name:string;value:number;color:string}[]; label?:string }) => {
  if (!active||!payload?.length) return null;
  return (
    <div className="bg-[#1c2128] border border-[var(--border-secondary)] rounded-xl px-3 py-2.5 text-xs shadow-xl">
      <p className="text-[var(--text-secondary)] mb-1 font-medium">{label}</p>
      {payload.map((p,i)=><p key={i} className="font-semibold" style={{color:p.color}}>{p.name}: {Number(p.value)>100?formatCurrency(p.value):formatNumber(p.value)}</p>)}
    </div>
  );
};

export default function ReportesPage() {
  const [tab, setTab] = useState<TabKey>('ventas');
  const [range, setRange] = useState<'7d'|'30d'|'90d'|'custom'>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [salesData, setSalesData] = useState<R[]>([]);
  const [salesSummary, setSalesSummary] = useState({ total:0, count:0, avg:0, gastos:0, utilidad:0 });
  const [margins, setMargins] = useState<R[]>([]);
  const [marginSummary, setMarginSummary] = useState({ totalSales:0, totalCost:0, grossProfit:0, expenses:0, netProfit:0, netMarginPct:0 });
  const [priceProducts, setPriceProducts] = useState<R[]>([]);
  const [priceHistory, setPriceHistory] = useState<R[]>([]);
  const [selectedPriceProduct, setSelectedPriceProduct] = useState('');
  const [forecasts, setForecasts] = useState<R[]>([]);
  const [debts, setDebts] = useState<R[]>([]);
  const [totalDebt, setTotalDebt] = useState(0);
  const [expirationData, setExpirationData] = useState<R[]>([]);
  const [transfers, setTransfers] = useState<R[]>([]);
  const [locations, setLocations] = useState<R[]>([]);
  const [locationFilter, setLocationFilter] = useState('');
  // Filtro por moneda del reporte de transferencias ('' = todas)
  const [currencies, setCurrencies] = useState<R[]>([]);
  const [currencyFilter, setCurrencyFilter] = useState('');
  // Modo de operación: el resumen de Ventas se agrupa por TURNO en modo turnos
  const workMode = useWorkMode();
  const isShiftsMode = workMode === 'shifts';
  // Día del reporte "Vendidos hoy" ('' = hoy)
  const [dayProductsDate, setDayProductsDate] = useState('');
  // Datos de los reportes de productos
  const [topProducts, setTopProducts] = useState<R[]>([]);
  const [dayProducts, setDayProducts] = useState<R[]>([]);

  const days = range==='7d'?7:range==='30d'?30:range==='90d'?90:30;
  const isCustomRange = range === 'custom';
  const dateFrom = isCustomRange && customFrom ? customFrom : undefined;
  const dateTo = isCustomRange && customTo ? customTo : undefined;

  // ── Moneda base y formato monetario de las exportaciones ──────────
  // Los PDF/CSV no deben imprimir un "$" genérico: cada importe se muestra
  // en la moneda en la que está expresado. Los montos nativos llevan el
  // símbolo de su moneda y los convertidos (que la API entrega en base)
  // llevan el código de la moneda base del negocio.
  const baseCurrency = currencies.find(c => Number(c.is_base) === 1);
  const baseCode = String(baseCurrency?.code ?? '');
  const baseSymbol = String(baseCurrency?.symbol ?? '');
  const currencyOf = (code?: string | null) => {
    const wanted = String(code ?? baseCode ?? '').trim().toUpperCase();
    const found = currencies.find(c => String(c.code ?? '').toUpperCase() === wanted);
    return { code: wanted, symbol: String(found?.symbol ?? '') };
  };
  /** Monto en la moneda nativa indicada (símbolo del catálogo o su código). */
  const moneyNative = (amount: number, code?: string | null) => {
    const cur = currencyOf(code);
    return formatMoney(amount, cur.symbol, cur.code);
  };
  /** Monto ya convertido a la moneda base del negocio. */
  const moneyBase = (amount: number) => formatMoney(amount, baseSymbol, baseCode);
  /**
   * Desglose por moneda de una fila, en sus valores NATIVOS:
   * "USD 120.00 · CUP 5,000.00". Acepta `{code: monto}` y `{code: {amount|total}}`.
   */
  const breakdownText = (breakdown: unknown): string => {
    if (!breakdown || typeof breakdown !== 'object') return '—';
    const parts: string[] = [];
    for (const [code, value] of Object.entries(breakdown as Record<string, unknown>)) {
      const obj = (value ?? {}) as { amount?: unknown; total?: unknown };
      const amount = typeof value === 'number' ? value : Number(obj.amount ?? obj.total ?? 0);
      if (!Number.isFinite(amount) || amount === 0) continue;
      parts.push(moneyNative(amount, code));
    }
    return parts.length > 0 ? parts.join(' · ') : '—';
  };

  const loadSales = useCallback(async () => {
    setLoading(true);
    const locQ = locationFilter ? `&location_id=${locationFilter}` : '';
    const fromDate = dateFrom ?? new Date(Date.now()-days*864e5).toISOString().slice(0,10);
    const toDate = dateTo ?? new Date().toISOString().slice(0,10);
    const dateQ = dateFrom ? `&from=${fromDate}&to=${toDate}` : '';
    const curQ = currencyFilter ? `&currency=${encodeURIComponent(currencyFilter)}` : '';

    // Fetch sales data
    let sales: R[] = [];
    try {
      const res = await fetch(`/api/reports?type=sales_detail&days=${days}${locQ}${dateQ}${curQ}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Error al cargar ventas' }));
        toast.error(String(err?.error ?? 'Error al cargar ventas'));
      } else {
        const d = await res.json();
        sales = Array.isArray(d) ? d as R[] : [];
      }
    } catch(e) { console.error('[loadSales]', e); toast.error('Error de red al cargar ventas'); }

    // Fetch expenses separately so a failure doesn't block sales data
    let expenses: R[] = [];
    try {
      const res = await fetch(`/api/expenses?from=${fromDate}&to=${toDate}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Error al cargar gastos' }));
        toast.error(String(err?.error ?? 'Error al cargar gastos'));
      } else {
        const e = await res.json();
        expenses = Array.isArray(e) ? e as R[] : [];
      }
    } catch(e) { console.error('[loadSales]', e); toast.error('Error de red al cargar gastos'); }

    setSalesData(sales);
    const totalV = sales.reduce((a,r)=>a+Number(r.total??0),0);
    const totalG = expenses.reduce((a,r)=>a+Number(r.amount??0),0);
    const cnt = sales.reduce((a,r)=>a+Number(r.count??0),0);
    setSalesSummary({ total:totalV, count:cnt, avg:cnt?totalV/cnt:0, gastos:totalG, utilidad:totalV-totalG });
    setLoading(false);
  }, [days, locationFilter, dateFrom, dateTo, currencyFilter]);

  const loadMargins = useCallback(async () => {
    setLoading(true);
    try {
      const locQ = locationFilter ? `&location_id=${locationFilter}` : '';
      const fromDate = dateFrom ?? new Date(Date.now()-days*864e5).toISOString().slice(0,10);
      const toDate = dateTo ?? new Date().toISOString().slice(0,10);
      const dateQ = dateFrom ? `&from=${fromDate}&to=${toDate}` : '';

      const [marginRes, expensesRes] = await Promise.all([
        fetch(`/api/reports?type=margins&days=${days}${locQ}${dateQ}`),
        fetch(`/api/expenses?from=${fromDate}&to=${toDate}`),
      ]);

      const marginsData = await marginRes.json();
      const margins = Array.isArray(marginsData) ? marginsData as R[] : [];
      setMargins(margins);

      // Calcular totales a partir de los datos de márgenes (que sí respetan el filtro days)
      const totalSales = margins.reduce((a, r) => a + Number(r.total_sold ?? 0), 0);
      const totalCost = margins.reduce((a, r) => a + Number(r.total_cost ?? 0), 0);
      const grossProfit = totalSales - totalCost;

      let expenses = 0;
      try {
        const expensesData = await expensesRes.json();
        expenses = (Array.isArray(expensesData) ? expensesData as R[] : [])
          .reduce((a, r) => a + Number(r.amount ?? 0), 0);
      } catch(e) { console.error('[loadMargins expenses]', e); }

      const netProfit = grossProfit - expenses;
      const netMarginPct = totalSales > 0 ? (netProfit / totalSales) * 100 : 0;
      setMarginSummary({ totalSales, totalCost, grossProfit, expenses, netProfit, netMarginPct });
    } catch(e) { console.error('[loadMargins]', e); }
    finally { setLoading(false); }
  }, [days, locationFilter]);

  const loadPriceHistory = useCallback(async (pid: string) => {
    if (!pid) return;
    setLoading(true);
    try {
      const d = await apiFetch<R[]>(`/api/reports?type=price_history&product_id=${pid}`);
      setPriceHistory(Array.isArray(d) ? d : []);
    } catch(e) { console.error('[loadPriceHistory]', e); }
    finally { setLoading(false); }
  }, []);

  const loadProducts = useCallback(async () => {
    try {
      const d = await apiFetch<R[]>('/api/products');
      const arr = Array.isArray(d) ? d : [];
      setPriceProducts(arr);
      if (arr.length && !selectedPriceProduct) { setSelectedPriceProduct(String(arr[0].id)); loadPriceHistory(String(arr[0].id)); }
    } catch(e) { console.error('[loadProducts]', e); }
  }, [selectedPriceProduct, loadPriceHistory]);

  const loadForecasts = useCallback(async () => {
    setLoading(true);
    try {
      const locQ = locationFilter ? `&location_id=${locationFilter}` : '';
      const d = await apiFetch<R[]>(`/api/reports?type=restock${locQ}`);
      setForecasts(Array.isArray(d) ? d : []);
    } catch(e) { console.error('[loadForecasts]', e); }
    finally { setLoading(false); }
  }, [locationFilter]);

  const loadDebts = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiFetch<R[]>('/api/reports?type=debts');
      const arr = Array.isArray(d) ? d : [];
      setDebts(arr);
      setTotalDebt(arr.reduce((a,r)=>a+Number(r.balance??0),0));
    } catch(e) { console.error('[loadDebts]', e); }
    finally { setLoading(false); }
  }, []);

  const loadExpirations = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiFetch<R[]>('/api/reports?type=expiration');
      const arr = Array.isArray(d) ? d : [];
      setExpirationData(arr);
    } catch(e) { console.error('[loadExpirations]', e); }
    finally { setLoading(false); }
  }, []);

  const loadTopProducts = useCallback(async () => {
    setLoading(true);
    try {
      const locQ = locationFilter ? `&location_id=${locationFilter}` : '';
      const fromDate = dateFrom ?? new Date(Date.now()-days*864e5).toISOString().slice(0,10);
      const toDate = dateTo ?? new Date().toISOString().slice(0,10);
      const dateQ = dateFrom ? `&from=${fromDate}&to=${toDate}` : '';
      const d = await apiFetch<R[]>(`/api/reports?type=top_products&days=${days}${locQ}${dateQ}`);
      setTopProducts(Array.isArray(d) ? d : []);
    } catch(e) { console.error('[loadTopProducts]', e); toast.error('Error al cargar los productos más vendidos'); }
    finally { setLoading(false); }
  }, [days, locationFilter, dateFrom, dateTo]);

  const loadDayProducts = useCallback(async () => {
    setLoading(true);
    try {
      const locQ = locationFilter ? `&location_id=${locationFilter}` : '';
      const dayQ = dayProductsDate ? `&day=${dayProductsDate}` : '';
      const d = await apiFetch<R[]>(`/api/reports?type=day_products&days=1${locQ}${dayQ}`);
      setDayProducts(Array.isArray(d) ? d : []);
    } catch(e) { console.error('[loadDayProducts]', e); toast.error('Error al cargar los productos vendidos en el día'); }
    finally { setLoading(false); }
  }, [locationFilter, dayProductsDate]);

  const loadTransfers = useCallback(async () => {
    setLoading(true);
    try {
      const locQ = locationFilter ? `&location_id=${locationFilter}` : '';
      const fromDate = dateFrom ?? new Date(Date.now()-days*864e5).toISOString().slice(0,10);
      const toDate = dateTo ?? new Date().toISOString().slice(0,10);
      const dateQ = dateFrom ? `&from=${fromDate}&to=${toDate}` : '';
      const curQ = currencyFilter ? `&currency=${encodeURIComponent(currencyFilter)}` : '';
      const d = await apiFetch<R[]>(`/api/reports?type=transfers&days=${days}${locQ}${dateQ}${curQ}`);
      setTransfers(Array.isArray(d) ? d : []);
    } catch(e) { console.error('[loadTransfers]', e); toast.error('Error al cargar transferencias'); }
    finally { setLoading(false); }
  }, [days, locationFilter, dateFrom, dateTo, currencyFilter]);

  // Cargar ubicaciones y monedas al montar
  useEffect(() => {
    api.getLocations().then(setLocations).catch(() => {});
    fetch('/api/currencies')
      .then(r => r.json())
      .then(d => setCurrencies(Array.isArray(d?.currencies) ? d.currencies as R[] : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tab==='ventas') loadSales();
    else if (tab==='top') loadTopProducts();
    else if (tab==='dia') loadDayProducts();
    else if (tab==='rentabilidad') loadMargins();
    else if (tab==='transferencias') loadTransfers();
    else if (tab==='precios') loadProducts();
    else if (tab==='reabastecimiento') loadForecasts();
    else if (tab==='vencimientos') loadExpirations();
    else if (tab==='cuentas') loadDebts();
  }, [tab, range, locationFilter, customFrom, customTo, currencyFilter, dayProductsDate, loadTopProducts, loadDayProducts]);

  const urgencyBadge = (u: string) => u==='critical'?<span className="badge-danger">Crítico</span>:u==='soon'?<span className="badge-warning">Pronto</span>:<span className="badge-success">OK</span>;

  // Exportar el reporte de transferencias a PDF (jsPDF + autotable)
  async function exportTransfersPDF() {
    if (transfers.length === 0) return;
    const { jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const doc = new jsPDF();

    const rangeLabel = days === 7 ? 'últimos 7 días' : days === 30 ? 'últimos 30 días' : 'últimos 90 días';
    const locName = locationFilter
      ? String(locations.find(l => String(l.id) === locationFilter)?.name ?? '—')
      : null;

    // Totales NATIVOS por moneda: cada pago y cada línea de producto se suman
    // en la moneda en la que realmente se registraron (no todo a la base).
    // Una venta puede tener varias líneas: el pago se cuenta una sola vez.
    const seen = new Set<string>();
    const transferByCur = new Map<string, number>();
    const subtotalByCur = new Map<string, number>();
    let totalTransferBase = 0;
    const addTo = (map: Map<string, number>, code: string, value: number) =>
      map.set(code, (map.get(code) ?? 0) + value);
    transfers.forEach(r => {
      const code = String(r.currency_code ?? baseCode ?? '').toUpperCase();
      addTo(subtotalByCur, code, Number(r.subtotal ?? 0));
      const pid = String(r.payment_id ?? '');
      if (pid && !seen.has(pid)) {
        seen.add(pid);
        addTo(transferByCur, code, Number(r.amount_transfer ?? 0));
        totalTransferBase += Number(r.amount_transfer_base ?? r.amount_transfer ?? 0);
      }
    });

    // Encabezado
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Reporte de Pagos por Transferencia', 14, 16);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(80);
    doc.text(`Período: ${rangeLabel}${locName ? ` · Almacén: ${locName}` : ''}${currencyFilter ? ` · Moneda: ${currencyFilter}` : ''}`, 14, 23);
    doc.text(`Generado: ${new Date().toLocaleString('es')}`, 14, 28);

    // Resumen
    autoTable(doc, {
      startY: 33,
      head: [['Concepto', 'Valor']],
      body: [
        ['Ventas por transferencia', String(seen.size)],
        ['Líneas', String(transfers.length)],
        ...[...transferByCur.entries()].map(([code, v]) => [`Total transferido · ${code}`, moneyNative(v, code)]),
        ...[...subtotalByCur.entries()].map(([code, v]) => [`Total productos · ${code}`, moneyNative(v, code)]),
        ...(transferByCur.size > 1
          ? [[`Equivalente total (${baseCode || 'moneda base'})`, moneyBase(totalTransferBase)]]
          : []),
      ],
      theme: 'grid',
      headStyles: { fillColor: [38, 101, 245], fontSize: 9 },
      bodyStyles: { fontSize: 9 },
    });
    let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

    // Detalle por producto
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`Pagos por transferencia (${transfers.length})`, 14, y);
    doc.setFont('helvetica', 'normal');
    autoTable(doc, {
      startY: y + 2,
      head: [['Fecha', 'Producto', 'Precio venta', 'Cant.', 'Subtotal', 'Moneda producto', 'Moneda pago', 'Teléfono', 'Ref. bancaria']],
      body: transfers.map(t => [
        String(t.date ?? '').slice(0, 16).replace('T', ' '),
        String(t.product_name ?? '—'),
        moneyNative(Number(t.unit_price ?? 0), String(t.item_currency_code ?? t.currency_code ?? baseCode)),
        formatNumber(Number(t.quantity ?? 0), 2),
        moneyNative(Number(t.subtotal ?? 0), String(t.item_currency_code ?? t.currency_code ?? baseCode)),
        String(t.item_currency_code ?? t.currency_code ?? '—'),
        String(t.currency_code ?? '—'),
        String(t.phone ?? '—'),
        String(t.bank_ref ?? '—'),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [38, 101, 245], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
    });

    doc.save(`transferencias-${days}d.pdf`);
  }

  const maxSalesTotal = salesData.length ? Math.max(...salesData.map(d => Number(d.total ?? 0))) : 0;
  const yMaxSales = Math.ceil(maxSalesTotal * 1.15 / 1000) * 1000 || 1000;
  const maxPriceVal = priceHistory.length ? Math.max(...priceHistory.map(d => Number(d.price ?? 0))) : 0;
  const yMaxPrice = Math.ceil(maxPriceVal * 1.15 / 1000) * 1000 || 1000;

  return (
    <div className="space-y-5">
        <div className="flex gap-1 overflow-x-auto pb-1">
          {tabs.map(t=>(
            <button key={t.key} onClick={()=>setTab(t.key)} className={cn('flex items-center gap-2 px-3 py-2 rounded-lg text-sm whitespace-nowrap transition-colors', tab===t.key?'bg-brand-600/20 text-brand-400 font-medium':'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[#161b22]')}>
              <t.icon size={15}/>{t.label}
            </button>
          ))}
        </div>

      {/* Barra de filtros: rango de fechas, almacén y moneda. Los controles
          se agrupan y envuelven para no desbordar el diseño en pantallas
          estrechas. */}
      {(tab==='ventas'||tab==='top'||tab==='dia'||tab==='rentabilidad'||tab==='transferencias'||tab==='reabastecimiento')&&(
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {(tab==='ventas'||tab==='top'||tab==='rentabilidad'||tab==='transferencias')&&(
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0">
              <div className="flex gap-2">
                {(['7d','30d','90d','custom'] as const).map(r=>(
                  <button key={r} onClick={()=>setRange(r)} className={cn('px-3 py-1.5 text-xs rounded-lg border transition-colors', range===r?'bg-brand-600 border-brand-600 text-white':'border-[var(--border-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[#6e7681]')}>
                    {r==='7d'?'7 días':r==='30d'?'30 días':r==='90d'?'90 días':'Personalizado'}
                  </button>
                ))}
              </div>
              {range==='custom'&&(
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-[var(--text-tertiary)]">Desde:</label>
                    <input type="date" className="input py-1.5 text-xs" value={customFrom} onChange={e=>setCustomFrom(e.target.value)} />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-[var(--text-tertiary)]">Hasta:</label>
                    <input type="date" className="input py-1.5 text-xs" value={customTo} onChange={e=>setCustomTo(e.target.value)} />
                  </div>
                </div>
              )}
            </div>
          )}
          {/* Filtro de fecha del reporte "Vendidos hoy" ('' = hoy) */}
          {tab==='dia'&&(
            <div className="flex items-center gap-2">
              <label className="text-xs text-[var(--text-tertiary)]">Día:</label>
              <input type="date" className="input py-1.5 text-xs" value={dayProductsDate} onChange={e=>setDayProductsDate(e.target.value)} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:ml-auto">
            {locations.length>0&&(tab==='ventas'||tab==='top'||tab==='dia'||tab==='rentabilidad'||tab==='transferencias'||tab==='reabastecimiento')&&(
              <div className="flex items-center gap-2 min-w-0">
                <Warehouse size={14} className="text-[var(--text-tertiary)] shrink-0" />
                <div className="w-[180px] max-w-full">
                  <SearchableSelect
                    options={[
                      { value: '', label: 'Todos los almacenes' },
                      ...locations.map(l => ({ value: String(l.id), label: String(l.name) }))
                    ]}
                    value={locationFilter}
                    onChange={v => setLocationFilter(v)}
                    placeholder="Todos los almacenes"
                    noResultsMessage="Sin almacenes"
                  />
                </div>
              </div>
            )}
            {(tab==='ventas'||tab==='transferencias')&&currencies.length>0&&(
              <div className="flex items-center gap-2 min-w-0">
                <Landmark size={14} className="text-[var(--text-tertiary)] shrink-0" />
                <div className="w-[190px] max-w-full">
                  <SearchableSelect
                    options={[
                      { value: '', label: 'Todas las monedas' },
                      ...currencies
                        .filter(c => Number(c.active) !== 0)
                        .map(c => ({ value: String(c.code), label: `${String(c.symbol ?? '')} ${String(c.code)}`.trim() })),
                    ]}
                    value={currencyFilter}
                    onChange={v => setCurrencyFilter(v)}
                    placeholder="Todas las monedas"
                    noResultsMessage="Sin monedas"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {loading&&<div className="flex justify-center h-48 items-center"><div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin"/></div>}

      {!loading&&tab==='ventas'&&(
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[{label:'Total ventas',value:formatCurrency(salesSummary.total),color:'text-blue-400',tip:'Suma total de ventas en el período (sin descuentos ni devoluciones)'},{label:'Nº ventas',value:String(salesSummary.count),color:'text-[var(--text-primary)]',tip:''},{label:'Ticket prom.',value:formatCurrency(salesSummary.avg),color:'text-purple-400',tip:'Valor promedio por venta = Total ventas ÷ Nº ventas'},{label:'Gastos',value:formatCurrency(salesSummary.gastos),color:'text-red-400',tip:'Suma de gastos operativos registrados en el período'},{label:'Utilidad',value:formatCurrency(salesSummary.utilidad),color:salesSummary.utilidad>=0?'text-green-400':'text-red-400',tip:'Ventas totales menos gastos del período'}].map(c=>(
              <div key={c.label} className="card p-4"><p className="text-xs text-[var(--text-tertiary)] mb-1">{c.tip ? <InfoTooltip content={c.tip} iconClassName="w-3 h-3 ml-0.5 inline-block -mt-0.5">{c.label}</InfoTooltip> : c.label}</p><p className={cn('text-lg font-semibold',c.color)}>{c.value}</p></div>
            ))}
          </div>
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Ventas por día</h3>
              <button onClick={()=>exportCSV(salesData,'ventas')} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>CSV</button>
            </div>
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={salesData} margin={{top:4,right:4,left:-15,bottom:0}}>
                <defs><linearGradient id="gv" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#2a84ff" stopOpacity={0.3}/><stop offset="95%" stopColor="#2a84ff" stopOpacity={0}/></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#21262d"/>
                <XAxis dataKey="date" tick={{fill:'#6e7681',fontSize:10}} tickLine={false} interval={Math.floor(days/7)}/>
                <YAxis domain={[0, yMaxSales]} tickFormatter={(v:number)=>v>=1000?`${(v/1000).toFixed(1)}k`:String(v)} tick={{fill:'#6e7681',fontSize:10}} tickLine={false} axisLine={false}/>
                <Tooltip content={<Tip/>}/>
                <Area type="monotone" dataKey="total" name="Ventas" stroke="#2a84ff" strokeWidth={2} fill="url(#gv)"/>
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Resumen diario de ventas desglosado por moneda.
              Una columna por cada moneda (incluida la base), con el monto
              NATIVO del día; solo aparece si hubo alguna venta en esa moneda. */}
          {salesData.length > 0 && (() => {
            const first = salesData[0] as R;
            const firstCurrencyNames = (first?.currency_names as Record<string, { name: string; symbol: string }> | undefined) ?? {};
            const baseCode = String(
              first?.base_code ?? currencies.find(c => Number(c.is_base) === 1)?.code ?? ''
            );

            // Monedas con alguna venta en el período (la base primero, luego alfabéticas)
            const codesWithSales = new Set<string>();
            for (const row of salesData) {
              const breakdown = (row as R).currency_breakdown as Record<string, number> | undefined;
              if (!breakdown) continue;
              for (const [code, val] of Object.entries(breakdown)) {
                if (Number(val) > 0) codesWithSales.add(code);
              }
            }
            const columns = Array.from(codesWithSales).sort((a, b) => {
              if (a === baseCode) return -1;
              if (b === baseCode) return 1;
              return a.localeCompare(b);
            });

            // Suma nativa de una moneda a lo largo de todo el período
            const sumBy = (code: string): number =>
              salesData.reduce((acc, r) => {
                const map = (r as R).currency_breakdown as Record<string, number> | undefined;
                return acc + Number(map?.[code] ?? 0);
              }, 0);

            function curInfo(code: string): { name: string; symbol: string } {
              return firstCurrencyNames[code] ?? { name: '', symbol: '' };
            }
            function curLabel(code: string): string {
              const info = firstCurrencyNames[code];
              return info ? `${info.symbol} ${info.name}`.trim() : code;
            }
            const colors = ['text-blue-400', 'text-purple-400', 'text-emerald-400', 'text-amber-400', 'text-rose-400', 'text-cyan-400'];

            // El tipo de cada moneda: física (efectivo) o digital (transferencia).
            const currencyTypes = (first?.currency_types as Record<string, 'cash' | 'digital'> | undefined) ?? {};
            const typeOf = (code: string): 'cash' | 'digital' => (currencyTypes[code] === 'digital' ? 'digital' : 'cash');

            // Total equivalente en la moneda base: las ventas en otras monedas
            // se convierten con la tasa congelada de cada venta.
            const baseName = baseCode || 'moneda base';
            const baseTotal = salesData.reduce((a, r) => a + Number((r as R).total ?? 0), 0);

            // Ayudas para el encabezado de la tabla
            const tipFecha = 'Día de la venta (agrupa todas las ventas de esa fecha).';
            const tipCurrency = (code: string) => `Ventas del día cobradas en ${curLabel(code)} (${typeOf(code) === 'digital' ? 'moneda digital' : 'moneda física'}), en su valor nativo.`;
            const tipTotalBase = `Total del día convertido a ${baseName} con la tasa de cambio congelada de cada venta.`;
            const totalCount = salesData.reduce((a, r) => a + Number((r as R).count ?? 0), 0);
            const tipCount = 'Número de ventas realizadas ese día.';

            // Exportar el desglose diario (una columna por moneda, valor nativo) a PDF.
            async function exportDailySummaryPDF() {
              const { jsPDF } = await import('jspdf');
              const autoTable = (await import('jspdf-autotable')).default;
              const doc = new jsPDF();

              const rangeLabel = isCustomRange
                ? `${dateFrom ?? ''} a ${dateTo ?? ''}`
                : days === 7 ? 'últimos 7 días' : days === 30 ? 'últimos 30 días' : `últimos ${days} días`;
              const locName = locationFilter
                ? String(locations.find(l => String(l.id) === locationFilter)?.name ?? '—')
                : null;

              const head = [[
                'Fecha',
                'Nº ventas',
                ...columns.map(code => `${curInfo(code).symbol ? `${curInfo(code).symbol} ` : ''}${code} (${typeOf(code) === 'digital' ? 'Digital' : 'Efectivo'})`),
                `Total (${baseCode || baseName})`,
              ]];
              const body = salesData.map(row => {
                const breakdown = (row as R).currency_breakdown as Record<string, number> | undefined;
                return [
                  String(row.date),
                  String(Number((row as R).count ?? 0)),
                  ...columns.map(code => formatNumber(Number(breakdown?.[code] ?? 0), 2)),
                  moneyBase(Number((row as R).total ?? 0)),
                ];
              });
              const foot = [[
                'Total',
                String(totalCount),
                ...columns.map(code => formatNumber(sumBy(code), 2)),
                moneyBase(baseTotal),
              ]];

              doc.setFontSize(14);
              doc.setFont('helvetica', 'bold');
              doc.text('Resumen diario de ventas', 14, 16);
              doc.setFontSize(10);
              doc.setFont('helvetica', 'normal');
              doc.setTextColor(80);
              doc.text(`Período: ${rangeLabel}${locName ? ` · Almacén: ${locName}` : ''}`, 14, 23);
              doc.text(`Generado: ${new Date().toLocaleString('es')}`, 14, 28);
              doc.setTextColor(0);

              autoTable(doc, {
                startY: 34,
                head,
                body,
                foot,
                showFoot: 'lastPage',
                theme: 'grid',
                styles: { fontSize: 8, halign: 'right' },
                headStyles: { fillColor: [38, 101, 245], fontSize: 8, halign: 'right' },
                footStyles: { fillColor: [230, 235, 245], textColor: [20, 20, 20], fontStyle: 'bold', fontSize: 8, halign: 'right' },
                columnStyles: { 0: { halign: 'left' } },
              });

              doc.save(`resumen-diario-${days}d.pdf`);
            }

            // Exportar el desglose diario a CSV: fecha, nº de ventas, una
            // columna por moneda (valor nativo) y el total en moneda base.
            function exportDailySummaryCSV() {
              const rows: Record<string, unknown>[] = salesData.map(row => {
                const breakdown = (row as R).currency_breakdown as Record<string, number> | undefined;
                const rec: Record<string, unknown> = {
                  'Fecha': String(row.date),
                  'Nº ventas': Number((row as R).count ?? 0),
                };
                for (const code of columns) rec[curLabel(code)] = Number(breakdown?.[code] ?? 0);
                rec[`Total (${baseName})`] = Number((row as R).total ?? 0);
                return rec;
              });
              const totals: Record<string, unknown> = { 'Fecha': 'Total', 'Nº ventas': totalCount };
              for (const code of columns) totals[curLabel(code)] = sumBy(code);
              totals[`Total (${baseName})`] = baseTotal;
              rows.push(totals);
              exportCSV(rows, `ventas-diario-${days}d`);
            }

            return (
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Resumen diario de ventas</h3>
                  <div className="flex items-center gap-2">
                    <button onClick={exportDailySummaryCSV} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>CSV</button>
                    <button onClick={exportDailySummaryPDF} className="btn-secondary flex items-center gap-1.5 text-xs"><FileDown size={13}/>PDF</button>
                  </div>
                </div>
                {/* Total del período por cada moneda con ventas */}
                <div className="flex flex-wrap gap-3 mb-4">
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-brand-500/30 bg-brand-600/10">
                    <span className="text-xs text-[var(--text-tertiary)]">Total · {baseName}</span>
                    <span className="text-sm font-bold text-brand-400">{formatCurrency(baseTotal)}</span>
                  </div>
                  {columns.map((code, i) => (
                    <div key={code} className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
                      <span className="text-xs text-[var(--text-tertiary)]">{curLabel(code)}</span>
                      <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-tertiary)]">{typeOf(code) === 'digital' ? 'Digital' : 'Efectivo'}</span>
                      <span className={`text-sm font-bold ${colors[i % colors.length]}`}>{formatMoney(sumBy(code), curInfo(code).symbol, code)}</span>
                    </div>
                  ))}
                </div>
                {/* Tabla diaria */}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[var(--border-primary)]">
                        <th className="px-3 py-2 text-left text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide"><InfoTooltip content={tipFecha} iconClassName="w-3 h-3 ml-0.5 inline-block -mt-0.5">Fecha</InfoTooltip></th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide"><InfoTooltip content={tipCount} iconClassName="w-3 h-3 ml-0.5 inline-block -mt-0.5">Nº ventas</InfoTooltip></th>
                        {columns.map(code => (
                          <th key={code} className="px-3 py-2 text-right text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide">
                            <span className="inline-flex items-center justify-end gap-1">
                              {typeOf(code) === 'digital' && (
                                <span className="text-[9px] font-semibold px-1 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">D</span>
                              )}
                              <InfoTooltip content={tipCurrency(code)} iconClassName="w-3 h-3 ml-0.5 inline-block -mt-0.5">{curLabel(code)}</InfoTooltip>
                            </span>
                          </th>
                        ))}
                        <th className="px-3 py-2 text-right text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide border-l border-[var(--border-primary)]"><InfoTooltip content={tipTotalBase} iconClassName="w-3 h-3 ml-0.5 inline-block -mt-0.5">Total · {baseCode}</InfoTooltip></th>
                      </tr>
                    </thead>
                    <tbody>
                      {salesData.map((row, i) => {
                        const breakdown = (row as R).currency_breakdown as Record<string, number> | undefined;
                        return (
                          <tr key={i} className="border-b border-[var(--border-primary)] last:border-0 hover:bg-[var(--bg-tertiary)]">
                            <td className="px-3 py-2.5 text-[var(--text-secondary)]">{String(row.date)}</td>
                            <td className="px-3 py-2.5 text-right text-[var(--text-primary)]">{Number((row as R).count ?? 0)}</td>
                            {columns.map((code, j) => (
                              <td key={code} className={`px-3 py-2.5 ${colors[j % colors.length]} text-right`}>{formatMoney(Number(breakdown?.[code] ?? 0), curInfo(code).symbol, code)}</td>
                            ))}
                            <td className="px-3 py-2.5 text-brand-400 text-right font-medium border-l border-[var(--border-primary)]">{formatCurrency(Number((row as R).total ?? 0))}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {/* Totales del período: suma de cada columna */}
                    <tfoot>
                      <tr className="border-t-2 border-[var(--border-primary)] bg-[var(--bg-secondary)] font-semibold">
                        <td className="px-3 py-2.5 text-[var(--text-primary)]">Total</td>
                        <td className="px-3 py-2.5 text-right text-[var(--text-primary)]">{totalCount}</td>
                        {columns.map((code, j) => (
                          <td key={code} className={`px-3 py-2.5 ${colors[j % colors.length]} text-right`}>{formatMoney(sumBy(code), curInfo(code).symbol, code)}</td>
                        ))}
                        <td className="px-3 py-2.5 text-brand-400 text-right border-l border-[var(--border-primary)]">{formatCurrency(baseTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* ── Modo por turnos: ventas agrupadas por TURNO de caja ──
              Una fila por turno, ordenado por fecha de inicio (abertura). */}
          {isShiftsMode && <ShiftsTable days={days} dateFrom={dateFrom} dateTo={dateTo} locationFilter={locationFilter} locations={locations} baseCode={baseCode} baseSymbol={baseSymbol} />}
        </div>
      )}

      {!loading&&tab==='top'&&(
        <div className="space-y-5">
          {(() => {
            const totalQty = topProducts.reduce((a,r)=>a+Number(r.quantity??0),0);
            const totalBase = topProducts.reduce((a,r)=>a+Number(r.total_base??0),0);
            const totalProfit = topProducts.reduce((a,r)=>a+Number(r.profit_base??0),0);
            const locName = locationFilter ? String(locations.find(l => String(l.id)===locationFilter)?.name ?? '—') : 'Todos los almacenes';
            const rangeLabel = isCustomRange ? `${dateFrom??''} a ${dateTo??''}` : days===7?'Últimos 7 días':days===30?'Últimos 30 días':days===90?'Últimos 90 días':`Últimos ${days} días`;

            const rowsForExport = topProducts.map((r,i)=>({
              'Posición': i+1,
              'Producto': String(r.product_name??'—'),
              'Categoría': String(r.category_name??'—'),
              'Cantidad vendida': Number(r.quantity??0),
              'Ventas': Number(r.sales_count??0),
              'Importe (base)': Number(r.total_base??0),
              'Ganancia (base)': Number(r.profit_base??0),
              'Desglose por moneda': breakdownText(r.currency_breakdown),
            }));

            async function exportExcel() {
              if (rowsForExport.length===0) return;
              await exportToXLSX(rowsForExport, `mas-vendidos-${days}d`, 'Más vendidos');
              toast.success('Excel descargado');
            }

            async function exportPDF() {
              if (topProducts.length===0) return;
              const { jsPDF } = await import('jspdf');
              const autoTable = (await import('jspdf-autotable')).default;
              const doc = new jsPDF();
              doc.setFontSize(14); doc.setFont('helvetica','bold');
              doc.text('Productos más vendidos', 14, 16);
              doc.setFontSize(10); doc.setFont('helvetica','normal'); doc.setTextColor(80);
              doc.text(`Período: ${rangeLabel} · Almacén: ${locName}`, 14, 23);
              doc.text(`Generado: ${new Date().toLocaleString('es')}`, 14, 28);
              doc.setTextColor(0);
              autoTable(doc, {
                startY: 34,
                head: [['#','Producto','Categoría','Cant.','Ventas',`Importe (${baseCode || 'base'})`,`Ganancia (${baseCode || 'base'})`,'Por moneda (nativo)']],
                body: topProducts.map((r,i)=>[
                  String(i+1),
                  String(r.product_name??'—'),
                  String(r.category_name??'—'),
                  formatNumber(Number(r.quantity??0),2),
                  String(Number(r.sales_count??0)),
                  moneyBase(Number(r.total_base??0)),
                  moneyBase(Number(r.profit_base??0)),
                  breakdownText(r.currency_breakdown),
                ]),
                foot: [['','Total','','',String(topProducts.length),moneyBase(totalBase),moneyBase(totalProfit)]],
                showFoot: 'lastPage',
                theme: 'striped',
                styles: { fontSize: 8 },
                headStyles: { fillColor: [38, 101, 245], fontSize: 8 },
                columnStyles: { 0: { cellWidth: 10 } },
              });
              doc.save(`mas-vendidos-${days}d.pdf`);
            }

            return (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  {[{label:'Unidades vendidas',value:formatNumber(totalQty,2),color:'text-blue-400'},{label:'Importe total (base)',value:formatCurrency(totalBase),color:'text-brand-400'},{label:'Ganancia (base)',value:formatCurrency(totalProfit),color:'text-green-400'}].map(c=>(
                    <div key={c.label} className="card p-4"><p className="text-xs text-[var(--text-tertiary)] mb-1">{c.label}</p><p className={cn('text-lg font-semibold',c.color)}>{c.value}</p></div>
                  ))}
                </div>
                <div className="card p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">Ranking de productos más vendidos</h3>
                      <p className="text-xs text-[var(--text-tertiary)] mt-0.5">{rangeLabel} · {locName} · ordenado por cantidad vendida</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={exportExcel} disabled={topProducts.length===0} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>Excel</button>
                      <button onClick={exportPDF} disabled={topProducts.length===0} className="btn-secondary flex items-center gap-1.5 text-xs"><FileDown size={13}/>PDF</button>
                    </div>
                  </div>
                  {topProducts.length===0?<p className="text-center text-[var(--text-tertiary)] py-8 text-sm">Sin ventas en este período</p>:(
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead><tr className="border-b border-[var(--border-primary)]">{['#','Producto','Categoría','Cant. vendida','Ventas','Importe (base)','Ganancia (base)','Desglose por moneda'].map(h=><th key={h} className={cn('px-3 py-2 text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide', h==='#'||h==='Producto'||h==='Categoría'?'text-left':'text-right')}>{h}</th>)}</tr></thead>
                        <tbody>{topProducts.map((r,i)=>{
                          const qty = Number(r.quantity??0);
                          const maxQty = Math.max(...topProducts.map(x=>Number(x.quantity??0)),1);
                          return (
                            <tr key={String(r.id)} className="border-b border-[var(--border-primary)] last:border-0 hover:bg-[var(--bg-tertiary)]">
                              <td className="px-3 py-2.5 text-[var(--text-tertiary)] font-medium">{i+1}</td>
                              <td className="px-3 py-2.5 text-[var(--text-primary)] font-medium">{String(r.product_name??'—')}{String(r.unit??'')?<span className="text-[10px] text-[var(--text-tertiary)] ml-1">({String(r.unit)})</span>:null}</td>
                              <td className="px-3 py-2.5 text-[var(--text-secondary)] text-xs">{String(r.category_name??'—')}</td>
                              <td className="px-3 py-2.5 text-right"><div className="flex items-center justify-end gap-2"><div className="bg-[var(--bg-muted)] rounded-full h-1.5 w-16 hidden sm:block"><div className="h-1.5 rounded-full bg-brand-500" style={{width:`${Math.min(100,(qty/maxQty)*100)}%`}}/></div><span className="text-[var(--text-primary)] font-medium">{formatNumber(qty,2)}</span></div></td>
                              <td className="px-3 py-2.5 text-right text-[var(--text-secondary)]">{String(r.sales_count??0)}</td>
                              <td className="px-3 py-2.5 text-right text-[var(--text-secondary)]">{formatCurrency(Number(r.total_base??0))}</td>
                              <td className={cn('px-3 py-2.5 text-right font-medium',Number(r.profit_base??0)>=0?'text-green-400':'text-red-400')}>{formatCurrency(Number(r.profit_base??0))}</td>
                              <td className="px-3 py-2.5 text-right text-xs text-[var(--text-secondary)] whitespace-nowrap">{breakdownText(r.currency_breakdown)}</td>
                            </tr>
                          );
                        })}</tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      )}

      {!loading&&tab==='dia'&&(
        <div className="space-y-5">
          {(() => {
            const totalQty = dayProducts.reduce((a,r)=>a+Number(r.quantity??0),0);
            const totalBase = dayProducts.reduce((a,r)=>a+Number(r.total_base??0),0);
            const locName = locationFilter ? String(locations.find(l => String(l.id)===locationFilter)?.name ?? '—') : 'Todos los almacenes';
            const dayLabel = dayProductsDate ? dayProductsDate.split('-').reverse().join('/') : 'Hoy';

            const rowsForExport = dayProducts.map((r,i)=>({
              'Posición': i+1,
              'Producto': String(r.product_name??'—'),
              'Categoría': String(r.category_name??'—'),
              'Cantidad total': Number(r.quantity??0),
              'Ventas': Number(r.sales_count??0),
              'Importe (base)': Number(r.total_base??0),
              'Desglose por moneda': breakdownText(r.currency_breakdown),
            }));

            async function exportExcel() {
              if (rowsForExport.length===0) return;
              await exportToXLSX(rowsForExport, `vendidos-${dayProductsDate||'hoy'}`, 'Vendidos en el día');
              toast.success('Excel descargado');
            }

            async function exportPDF() {
              if (dayProducts.length===0) return;
              const { jsPDF } = await import('jspdf');
              const autoTable = (await import('jspdf-autotable')).default;
              const doc = new jsPDF();
              doc.setFontSize(14); doc.setFont('helvetica','bold');
              doc.text('Productos vendidos en el día', 14, 16);
              doc.setFontSize(10); doc.setFont('helvetica','normal'); doc.setTextColor(80);
              doc.text(`Día: ${dayLabel} · Almacén: ${locName}`, 14, 23);
              doc.text(`Generado: ${new Date().toLocaleString('es')}`, 14, 28);
              doc.setTextColor(0);
              autoTable(doc, {
                startY: 34,
                head: [['#','Producto','Categoría','Cantidad total','Ventas',`Importe (${baseCode || 'base'})`,'Por moneda (nativo)']],
                body: dayProducts.map((r,i)=>[
                  String(i+1),
                  String(r.product_name??'—'),
                  String(r.category_name??'—'),
                  formatNumber(Number(r.quantity??0),2),
                  String(Number(r.sales_count??0)),
                  moneyBase(Number(r.total_base??0)),
                  breakdownText(r.currency_breakdown),
                ]),
                foot: [['','Total','',formatNumber(totalQty,2),String(dayProducts.length),moneyBase(totalBase)]],
                showFoot: 'lastPage',
                theme: 'striped',
                styles: { fontSize: 8 },
                headStyles: { fillColor: [16, 185, 129], fontSize: 8 },
                columnStyles: { 0: { cellWidth: 10 } },
              });
              doc.save(`vendidos-${dayProductsDate||'hoy'}.pdf`);
            }

            return (
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">Productos vendidos en el día</h3>
                    <p className="text-xs text-[var(--text-tertiary)] mt-0.5">{dayLabel} · {locName} · {formatNumber(totalQty,2)} unidades en {dayProducts.length} producto(s)</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={exportExcel} disabled={dayProducts.length===0} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>Excel</button>
                    <button onClick={exportPDF} disabled={dayProducts.length===0} className="btn-secondary flex items-center gap-1.5 text-xs"><FileDown size={13}/>PDF</button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 mb-4">
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-brand-500/30 bg-brand-600/10">
                    <span className="text-xs text-[var(--text-tertiary)]">Importe del día (base)</span>
                    <span className="text-sm font-bold text-brand-400">{formatCurrency(totalBase)}</span>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
                    <span className="text-xs text-[var(--text-tertiary)]">Unidades</span>
                    <span className="text-sm font-bold text-[var(--text-primary)]">{formatNumber(totalQty,2)}</span>
                  </div>
                </div>
                {dayProducts.length===0?<p className="text-center text-[var(--text-tertiary)] py-8 text-sm">Sin ventas en este día</p>:(
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="border-b border-[var(--border-primary)]">{['#','Producto','Categoría','Cantidad total','Ventas','Importe (base)','Desglose por moneda'].map(h=><th key={h} className={cn('px-3 py-2 text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide', h==='#'||h==='Producto'||h==='Categoría'?'text-left':'text-right')}>{h}</th>)}</tr></thead>
                      <tbody>{dayProducts.map((r,i)=>(
                        <tr key={String(r.id)} className="border-b border-[var(--border-primary)] last:border-0 hover:bg-[var(--bg-tertiary)]">
                          <td className="px-3 py-2.5 text-[var(--text-tertiary)] font-medium">{i+1}</td>
                          <td className="px-3 py-2.5 text-[var(--text-primary)] font-medium">{String(r.product_name??'—')}{String(r.unit??'')?<span className="text-[10px] text-[var(--text-tertiary)] ml-1">({String(r.unit)})</span>:null}</td>
                          <td className="px-3 py-2.5 text-[var(--text-secondary)] text-xs">{String(r.category_name??'—')}</td>
                          <td className="px-3 py-2.5 text-right text-[var(--text-primary)] font-medium">{formatNumber(Number(r.quantity??0),2)}</td>
                          <td className="px-3 py-2.5 text-right text-[var(--text-secondary)]">{String(r.sales_count??0)}</td>
                          <td className="px-3 py-2.5 text-right text-[var(--text-secondary)]">{formatCurrency(Number(r.total_base??0))}</td>
                          <td className="px-3 py-2.5 text-right text-xs text-[var(--text-secondary)] whitespace-nowrap">{breakdownText(r.currency_breakdown)}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {!loading&&tab==='rentabilidad'&&(
        <div className="space-y-5">
          {/* Resumen de costos y márgenes */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            {[
              { label:'Ventas totales', value:formatCurrency(marginSummary.totalSales), color:'text-blue-400', tip:'Suma total de ventas en el período' },
              { label:'Costo ventas (COGS)', value:formatCurrency(marginSummary.totalCost), color:'text-orange-400', tip:'Costo total de los productos vendidos = Σ(cantidad × costo unitario)' },
              { label:'Margen bruto', value:formatCurrency(marginSummary.grossProfit), color:'text-green-400', tip:'Ventas totales menos costo de ventas. Ganancia antes de gastos operativos.' },
              { label:'Gastos operativos', value:formatCurrency(marginSummary.expenses), color:'text-red-400', tip:'Suma de gastos operativos registrados en el período (salarios, servicios, etc.)' },
              { label:'Margen neto', value:formatCurrency(marginSummary.netProfit), color:marginSummary.netProfit>=0?'text-emerald-400':'text-red-400', tip:'Margen bruto menos gastos operativos. Ganancia real del negocio.' },
              { label:'% Margen neto', value:`${formatNumber(marginSummary.netMarginPct,1)}%`, color:marginSummary.netMarginPct>=15?'text-emerald-400':marginSummary.netMarginPct>=5?'text-yellow-400':'text-red-400', tip:'Porcentaje de margen neto sobre ventas = (Margen neto ÷ Ventas) × 100' },
            ].map(c=>(
              <div key={c.label} className="card p-4">
                <p className="text-xs text-[var(--text-tertiary)] mb-1">{c.tip ? <InfoTooltip content={c.tip} iconClassName="w-3 h-3 ml-0.5 inline-block -mt-0.5">{c.label}</InfoTooltip> : c.label}</p>
                <p className={cn('text-lg font-semibold',c.color)}>{c.value}</p>
              </div>
            ))}
          </div>

          {/* Barra visual de desglose */}
          {marginSummary.totalSales > 0 && (
            <div className="card p-5">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Desglose de cada peso vendido</h3>
              <div className="flex h-8 rounded-lg overflow-hidden text-xs font-medium">
                {(() => {
                  const costPct = (marginSummary.totalCost / marginSummary.totalSales) * 100;
                  const expensePct = (marginSummary.expenses / marginSummary.totalSales) * 100;
                  const profitPct = (marginSummary.netProfit / marginSummary.totalSales) * 100;
                  const totalPct = costPct + expensePct + Math.max(0, profitPct);
                  const norm = (v: number) => totalPct > 0 ? (v / totalPct) * 100 : 0;
                  return (
                    <>
                      {costPct > 0 && <div className="flex items-center justify-center bg-orange-600/70 text-orange-200" style={{width:`${norm(costPct)}%`}}>Costo {formatNumber(costPct,1)}%</div>}
                      {expensePct > 0 && <div className="flex items-center justify-center bg-red-600/70 text-red-200" style={{width:`${norm(expensePct)}%`}}>Gastos {formatNumber(expensePct,1)}%</div>}
                      {profitPct >= 0 && <div className="flex items-center justify-center bg-green-600/70 text-green-200" style={{width:`${norm(profitPct)}%`}}>Ganancia {formatNumber(profitPct,1)}%</div>}
                      {profitPct < 0 && <div className="flex items-center justify-center bg-red-800/70 text-red-300" style={{width:`${norm(Math.abs(profitPct))}%`}}>Pérdida {formatNumber(Math.abs(profitPct),1)}%</div>}
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Tabla de margen por producto */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Margen por producto</h3>
              <button onClick={()=>exportCSV(margins,'rentabilidad')} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>CSV</button>
            </div>
            {margins.length===0?<p className="text-center text-[var(--text-tertiary)] py-8 text-sm">Sin datos en este período</p>:(
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-[var(--border-primary)]">{['Producto','P.Venta','Costo','Margen','%','Vendido','Costo total','Ganancia bruta'].map(h=>{
                const tips: Record<string,string> = {
                  'P.Venta':'Precio de venta al público promedio en el período',
                  'Costo':'Costo unitario promedio del producto',
                  'Margen':'Ganancia bruta por unidad = Precio de venta - Costo',
                  '%':'Porcentaje de margen sobre el precio de venta',
                  'Vendido':'Total vendido del producto en el período (cantidad × precio)',
                  'Costo total':'Costo total de las unidades vendidas = Σ(cantidad × costo)',
                  'Ganancia bruta':'Utilidad bruta total = Vendido - Costo total',
                };
                return <th key={h} className="px-3 py-2 text-left text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide">{tips[h] ? <InfoTooltip content={tips[h]} iconClassName="w-3 h-3 ml-0.5 inline-block -mt-0.5">{h}</InfoTooltip> : h}</th>;
              })}</tr></thead>
                  <tbody>{margins.map((m,i)=>{
                    const gProfit = Number(m.gross_profit ?? 0);
                    return (
                    <tr key={i} className="border-b border-[var(--border-primary)] last:border-0 hover:bg-[var(--bg-tertiary)]">
                      <td className="px-3 py-2.5 text-[var(--text-primary)] font-medium">{String(m.name)}</td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">{formatCurrency(Number(m.sale_price))}</td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">{formatCurrency(Number(m.cost))}</td>
                      <td className="px-3 py-2.5 text-green-400">{formatCurrency(Number(m.margin))}</td>
                      <td className="px-3 py-2.5"><div className="flex items-center gap-2"><div className="flex-1 bg-[var(--bg-muted)] rounded-full h-1.5 max-w-[60px]"><div className="h-1.5 rounded-full bg-brand-500" style={{width:`${Math.min(100,Number(m.margin_pct))}%`}}/></div><span className={cn('text-xs font-medium',Number(m.margin_pct)>=20?'text-green-400':Number(m.margin_pct)>=10?'text-yellow-400':'text-red-400')}>{formatNumber(Number(m.margin_pct),1)}%</span></div></td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">{formatCurrency(Number(m.total_sold))}</td>
                      <td className="px-3 py-2.5 text-orange-400">{formatCurrency(Number(m.total_cost))}</td>
                      <td className="px-3 py-2.5"><span className={cn('font-medium',gProfit>=0?'text-green-400':'text-red-400')}>{formatCurrency(gProfit)}</span></td>
                    </tr>
                  )})}</tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {!loading&&tab==='transferencias'&&(
        <div className="space-y-5">
          {(() => {
            // Total transferido agrupando por pago (una venta puede tener varias líneas).
            // Se suma el monto convertido a la moneda base (amount_transfer_base)
            // para que ventas cobradas en moneda extranjera no distorsionen el total.
            const seen = new Set<string>();
            let totalTransfer = 0;
            let totalSubtotal = 0;
            transfers.forEach(r => {
              totalSubtotal += Number(r.subtotal ?? 0);
              const pid = String(r.payment_id ?? '');
              if (pid && !seen.has(pid)) { seen.add(pid); totalTransfer += Number(r.amount_transfer_base ?? r.amount_transfer ?? 0); }
            });
            return (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label:'Total transferido', value:formatCurrency(totalTransfer), color:'text-brand-400', tip:'Suma de los pagos por transferencia en el período (una vez por venta)' },
                  { label:'Ventas por transferencia', value:String(seen.size), color:'text-[var(--text-primary)]', tip:'Número de ventas pagadas total o parcialmente por transferencia' },
                  { label:'Total productos', value:formatCurrency(totalSubtotal), color:'text-blue-400', tip:'Suma de los subtotales de las líneas de producto vendidas' },
                  { label:'Líneas', value:String(transfers.length), color:'text-purple-400', tip:'Número de líneas de producto en el reporte' },
                ].map(c=>(
                  <div key={c.label} className="card p-4"><p className="text-xs text-[var(--text-tertiary)] mb-1">{c.tip ? <InfoTooltip content={c.tip} iconClassName="w-3 h-3 ml-0.5 inline-block -mt-0.5">{c.label}</InfoTooltip> : c.label}</p><p className={cn('text-lg font-semibold',c.color)}>{c.value}</p></div>
                ))}
              </div>
            );
          })()}

          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">Pagos por transferencia</h3>
                <p className="text-xs text-[var(--text-tertiary)] mt-0.5">Productos vendidos con pago por transferencia (monedas digitales), teléfono del cliente y referencia bancaria</p>
              </div>
              <div className="flex gap-2">
                <button onClick={()=>exportCSV(transfers,'transferencias')} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>CSV</button>
                <button onClick={exportTransfersPDF} disabled={transfers.length===0} className="btn-secondary flex items-center gap-1.5 text-xs"><FileDown size={13}/>PDF</button>
              </div>
            </div>
            {transfers.length===0?<p className="text-center text-[var(--text-tertiary)] py-8 text-sm">Sin pagos por transferencia en este período</p>:(
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-[var(--border-primary)]">{['Fecha','Producto','Precio venta','Cant.','Subtotal','Moneda','Teléfono','Ref. bancaria'].map(h=><th key={h} className="px-3 py-2 text-left text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide">{h}</th>)}</tr></thead>
                  <tbody>{transfers.map((t,i)=>(
                    <tr key={`${String(t.payment_id)}-${i}`} className="border-b border-[var(--border-primary)] last:border-0 hover:bg-[var(--bg-tertiary)]">
                      <td className="px-3 py-2.5 text-[var(--text-secondary)] text-xs whitespace-nowrap">{String(t.date ?? '').slice(0,16).replace('T',' ')}</td>
                      <td className="px-3 py-2.5 text-[var(--text-primary)] font-medium">{String(t.product_name)}</td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)] whitespace-nowrap">{moneyNative(Number(t.unit_price), String(t.item_currency_code ?? t.currency_code ?? baseCode))}</td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)] whitespace-nowrap">{formatNumber(Number(t.quantity),2)}</td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)] whitespace-nowrap">{moneyNative(Number(t.subtotal), String(t.item_currency_code ?? t.currency_code ?? baseCode))}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-brand-500/10 text-brand-400 border border-brand-500/20">{String(t.currency_code ?? '—')}</span>
                        <span className={`ml-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border ${t.currency_type === 'digital' ? 'bg-purple-500/10 text-purple-400 border-purple-500/20' : 'bg-[var(--bg-muted)] text-[var(--text-tertiary)] border-[var(--border-primary)]'}`}>{t.currency_type === 'digital' ? 'Digital' : 'Efectivo'}</span>
                      </td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)] whitespace-nowrap">{String(t.phone ?? '—')}</td>
                      <td className="px-3 py-2.5 font-mono text-xs text-[var(--text-secondary)]">{String(t.bank_ref ?? '—')}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {!loading&&tab==='precios'&&(
        <div className="card p-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)] flex-1">Historial de precios de compra</h3>
            <select className="input max-w-xs" value={selectedPriceProduct} onChange={e=>{setSelectedPriceProduct(e.target.value);loadPriceHistory(e.target.value);}}>
              <option value="">Selecciona un producto</option>
              {priceProducts.map(p=><option key={String(p.id)} value={String(p.id)}>{String(p.name)}</option>)}
            </select>
          </div>
          {priceHistory.length===0?<div className="flex flex-col items-center justify-center py-14 text-[var(--text-tertiary)]"><TrendingDown size={32} className="mb-3 opacity-40"/><p className="text-sm">Selecciona un producto para ver el historial</p></div>:(
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={priceHistory} margin={{top:4,right:4,left:-15,bottom:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#21262d"/>
                <XAxis dataKey="date" tick={{fill:'#6e7681',fontSize:10}} tickLine={false}/>
                <YAxis domain={[0, yMaxPrice]} tickFormatter={(v:number)=>v>=1000?`${(v/1000).toFixed(1)}k`:String(v)} tick={{fill:'#6e7681',fontSize:10}} tickLine={false} axisLine={false}/>
                <Tooltip content={<Tip/>}/>
                <Legend iconSize={10} wrapperStyle={{fontSize:11,color:'#8b949e'}}/>
                {Array.from(new Set(priceHistory.map(p=>String(p.supplier_name)))).map((s,i)=>(
                  <Line key={s} type="monotone" dataKey="price" data={priceHistory.filter(p=>p.supplier_name===s)} name={s} stroke={`hsl(${i*60+200},70%,60%)`} strokeWidth={2} dot={{r:4}} connectNulls/>
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      )}

      {!loading&&tab==='reabastecimiento'&&(
        <div className="space-y-5">
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div><h3 className="text-sm font-semibold text-[var(--text-primary)]">Proyección de reabastecimiento</h3><p className="text-xs text-[var(--text-tertiary)] mt-0.5">Basado en ventas promedio de los últimos 30 días</p></div>
              <div className="flex gap-2">
                <button onClick={loadForecasts} className="btn-secondary flex items-center gap-1.5 text-xs"><RefreshCw size={13}/>Actualizar</button>
                <button onClick={()=>exportCSV(forecasts,'reabastecimiento')} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>CSV</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-[var(--border-primary)]">{['Producto','Stock actual','Venta/día','Días restantes','Fecha pedido','Urgencia'].map(h=>{
              const tips: Record<string,string> = {
                'Venta/día':'Promedio de unidades vendidas por día en los últimos 30 días',
                'Días restantes':'Días estimados hasta agotar stock según el ritmo actual de ventas',
                'Fecha pedido':'Fecha estimada en la que se debe realizar el pedido al proveedor',
                'Urgencia':'Prioridad de reabastecimiento basada en los días restantes',
              };
              return <th key={h} className="px-3 py-2 text-left text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide">{tips[h] ? <InfoTooltip content={tips[h]} iconClassName="w-3 h-3 ml-0.5 inline-block -mt-0.5">{h}</InfoTooltip> : h}</th>;
            })}</tr></thead>
                <tbody>{forecasts.map(f=>(
                  <tr key={String(f.id)} className="border-b border-[var(--border-primary)] last:border-0 hover:bg-[var(--bg-tertiary)]">
                    <td className="px-3 py-2.5 text-[var(--text-primary)] font-medium">{String(f.name)}</td>
                    <td className="px-3 py-2.5 text-[var(--text-secondary)]">{formatNumber(Number(f.stock),1)}</td>
                    <td className="px-3 py-2.5 text-[var(--text-secondary)]">{Number(f.avg_daily_sales)>0?formatNumber(Number(f.avg_daily_sales),2):'—'}</td>
                    <td className="px-3 py-2.5"><span className={cn('font-medium',Number(f.days_until_empty)<=3?'text-red-400':Number(f.days_until_empty)<=7?'text-yellow-400':'text-green-400')}>{Number(f.days_until_empty)>=9999?'∞':`${Number(f.days_until_empty)}d`}</span></td>
                    <td className="px-3 py-2.5 text-[var(--text-secondary)] text-xs">{Number(f.days_until_empty)>=9999?'—':String(f.restock_date)}</td>
                    <td className="px-3 py-2.5">{urgencyBadge(String(f.urgency))}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {!loading&&tab==='vencimientos'&&(
        <div className="space-y-5">
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">Productos vencidos y próximos a vencer</h3>
                <p className="text-xs text-[var(--text-tertiary)] mt-0.5">Productos perecederos con fecha de caducidad registrada</p>
              </div>
              <button onClick={()=>exportCSV(expirationData,'vencimientos')} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>CSV</button>
            </div>
            {expirationData.length===0?<p className="text-center text-[var(--text-tertiary)] py-8 text-sm">No hay productos perecederos con fecha de caducidad registrada 🎉</p>:(
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-[var(--border-primary)]">{['Estado','Producto','Categoría','Stock','Vence','Días'].map(h=><th key={h} className="px-3 py-2 text-left text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide">{h}</th>)}</tr></thead>
                  <tbody>
                    {(() => {
                      const groups: { label: string; color: string; bgColor: string; statuses: string[] }[] = [
                        { label: '🔴 Vencidos', color:'text-red-400', bgColor:'bg-red-500/5', statuses:['expired'] },
                        { label: '⚠️ Críticos (≤5 días)', color:'text-red-400', bgColor:'bg-red-500/5', statuses:['critical'] },
                        { label: '⚠️ Por vencer (6-15 días)', color:'text-orange-400', bgColor:'bg-orange-500/5', statuses:['warning'] },
                        { label: '📅 Próximos (16-30 días)', color:'text-yellow-400', bgColor:'bg-yellow-500/5', statuses:['info'] },
                        { label: '✅ Vigentes (>30 días)', color:'text-green-400', bgColor:'bg-green-500/5', statuses:['future'] },
                      ];

                      const rows: React.ReactNode[] = [];
                      for (const group of groups) {
                        const items = expirationData.filter(p => group.statuses.includes(String(p.status)));
                        if (items.length === 0) continue;
                        rows.push(
                          <tr key={group.label} className="border-b border-[var(--border-primary)]">
                            <td colSpan={6} className={`px-3 py-2 ${group.bgColor}`}>
                              <span className={`text-xs font-semibold ${group.color}`}>{group.label} · {items.length} producto(s)</span>
                            </td>
                          </tr>
                        );
                        items.forEach(p => {
                          const daysLeft = Number(p.days_left);
                          const formatted = String(p.expiration_date).split('-').reverse().join('/');
                          rows.push(
                            <tr key={String(p.id)} className="border-b border-[var(--border-primary)] last:border-0 hover:bg-[var(--bg-tertiary)]">
                              <td className="px-3 py-2.5">
                                {daysLeft < 0
                                  ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/15 text-red-300 text-xs font-medium">Vencido</span>
                                  : daysLeft <= 5
                                    ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/15 text-red-300 text-xs font-medium">Crítico</span>
                                    : daysLeft <= 15
                                      ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-300 text-xs font-medium">Pronto</span>
                                      : daysLeft <= 30
                                        ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-yellow-500/15 text-yellow-300 text-xs font-medium">Próximo</span>
                                        : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-green-500/15 text-green-300 text-xs font-medium">Vigente</span>
                                }
                              </td>
                              <td className="px-3 py-2.5 text-[var(--text-primary)] font-medium">{String(p.name)}</td>
                              <td className="px-3 py-2.5 text-[var(--text-secondary)] text-xs">{String(p.category_name??'—')}</td>
                              <td className="px-3 py-2.5 text-[var(--text-secondary)]">{formatNumber(Number(p.stock),1)} {String(p.unit)}</td>
                              <td className="px-3 py-2.5 text-[var(--text-secondary)] text-xs">{formatted}</td>
                              <td className="px-3 py-2.5">
                                <span className={cn(
                                  'font-medium text-xs',
                                  daysLeft < 0 ? 'text-red-400' : daysLeft <= 5 ? 'text-red-400' : daysLeft <= 15 ? 'text-orange-400' : daysLeft <= 30 ? 'text-yellow-400' : 'text-green-400'
                                )}>
                                  {daysLeft < 0 ? `${Math.abs(daysLeft)}d vencido` : `${daysLeft}d`}
                                </span>
                              </td>
                            </tr>
                          );
                        });
                      }
                      return rows;
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {!loading&&tab==='cuentas'&&(
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="card p-5"><p className="text-xs text-[var(--text-tertiary)] mb-1"><InfoTooltip content="Suma total de saldos pendientes de todos los clientes" iconClassName="w-3 h-3 ml-0.5 inline-block -mt-[1px]">Total por cobrar</InfoTooltip></p><p className="text-2xl font-semibold text-red-400">{formatCurrency(totalDebt)}</p></div>
            <div className="card p-5"><p className="text-xs text-[var(--text-tertiary)] mb-1">Clientes con deuda</p><p className="text-2xl font-semibold text-[var(--text-primary)]">{debts.length}</p></div>
          </div>
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Cuentas pendientes</h3>
              <button onClick={()=>exportCSV(debts,'cuentas')} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>CSV</button>
            </div>
            {debts.length===0?<p className="text-center text-[var(--text-tertiary)] py-8 text-sm">No hay cuentas pendientes 🎉</p>:(
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-[var(--border-primary)]">{['Cliente','Teléfono','Saldo','% del total'].map(h=><th key={h} className="px-3 py-2 text-left text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide">{h}</th>)}</tr></thead>
                  <tbody>{debts.map(d=>(
                    <tr key={String(d.id)} className="border-b border-[var(--border-primary)] last:border-0 hover:bg-[var(--bg-tertiary)]">
                      <td className="px-3 py-2.5 text-[var(--text-primary)] font-medium">{String(d.name)}</td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">{String(d.phone??'—')}</td>
                      <td className="px-3 py-2.5 text-red-400 font-medium">{formatCurrency(Number(d.balance))}</td>
                      <td className="px-3 py-2.5"><div className="flex items-center gap-2"><div className="flex-1 bg-[var(--bg-muted)] rounded-full h-1.5 max-w-[60px]"><div className="h-1.5 rounded-full bg-red-500" style={{width:`${Math.min(100,(Number(d.balance)/totalDebt)*100)}%`}}/></div><span className="text-xs text-[var(--text-secondary)]">{formatNumber((Number(d.balance)/totalDebt)*100,1)}%</span></div></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tabla de ventas agrupadas por TURNO (modo por turnos) ─────────
// Una fila por turno de caja del período, ORDENADO POR LA FECHA DE INICIO
// del turno (la devuelve la API con ORDER BY opened_at ASC). Muestra la
// ventana del turno, el vendedor, el arqueo (si cerró) y sus ventas.
function ShiftsTable({ days, dateFrom, dateTo, locationFilter, locations, baseCode, baseSymbol }: { days: number; dateFrom?: string; dateTo?: string; locationFilter: string; locations: R[]; baseCode: string; baseSymbol: string }) {
  const [shifts, setShifts] = useState<R[]>([]);
  const [loadingShifts, setLoadingShifts] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoadingShifts(true);
    const locQ = locationFilter ? `&location_id=${locationFilter}` : '';
    const dateQ = dateFrom && dateTo ? `&from=${dateFrom}&to=${dateTo}` : '';
    apiFetch<R[]>(`/api/reports?type=sales_detail&days=${days}&group_by=shift${locQ}${dateQ}`)
      .then(d => { if (alive) setShifts(Array.isArray(d) ? d : []); })
      .catch(() => { if (alive) setShifts([]); })
      .finally(() => { if (alive) setLoadingShifts(false); });
    return () => { alive = false; };
  }, [days, dateFrom, dateTo, locationFilter]);

  const locName = locationFilter ? String(locations.find(l => String(l.id)===locationFilter)?.name ?? '—') : 'Todas las cajas';
  const rangeLabel = dateFrom && dateTo ? `${dateFrom} a ${dateTo}` : days===7?'Últimos 7 días':days===30?'Últimos 30 días':`Últimos ${days} días`;

  // La API entrega los importes del turno convertidos a la moneda base: el PDF
  // los rotula con el código/símbolo de esa moneda en lugar de un "$" genérico.
  const moneyBase = (n: number) => formatMoney(n, baseSymbol, baseCode);
  /** Ventas del turno en cada moneda, en su valor nativo. */
  const shiftBreakdown = (r: R): string => {
    const bd = (r.currency_breakdown ?? {}) as Record<string, unknown>;
    const parts = Object.entries(bd)
      .map(([code, v]) => [code, Number(v ?? 0)] as const)
      .filter(([, amount]) => Number.isFinite(amount) && amount !== 0)
      .map(([code, amount]) => formatMoney(amount, undefined, code));
    return parts.length > 0 ? parts.join(' · ') : '—';
  };

  const totalSales = shifts.reduce((a,r)=>a+Number(r.total??0),0);
  const totalCount = shifts.reduce((a,r)=>a+Number(r.count??0),0);
  const totalDiff = shifts.reduce((a,r)=>a+Number(r.difference??0),0);
  const closedCount = shifts.filter(r=>r.closed_at).length;

  const fmtTs = (s: unknown) => {
    const raw = String(s ?? '');
    return raw ? raw.slice(0,16).replace('T',' ') : '—';
  };

  async function exportExcel() {
    if (shifts.length===0) return;
    await exportToXLSX(shifts.map(r=>({
      'Inicio del turno': fmtTs(r.opened_at_local),
      'Cierre': r.closed_at ? fmtTs(r.closed_at_local) : 'Abierto',
      'Caja': String(r.pos_name??'—'),
      'Abierto por': String(r.user_name??'—'),
      'Estado': r.closed_at ? 'Cerrado' : 'Abierto',
      'Fondo inicial': Number(r.opening_cash??0),
      'Ventas': Number(r.total??0),
      'Ventas por moneda': shiftBreakdown(r),
      'Nº ventas': Number(r.count??0),
      'Abonos': Number(r.customer_payments??0),
      'Gastos': Number(r.expenses??0),
      'Esperado': r.expected_cash!=null?Number(r.expected_cash):null,
      'Contado': r.closing_cash!=null?Number(r.closing_cash):null,
      'Diferencia': r.difference!=null?Number(r.difference):null,
    })), 'ventas-por-turno', 'Ventas por turno');
    toast.success('Excel descargado');
  }

  async function exportPDF() {
    if (shifts.length===0) return;
    const { jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14); doc.setFont('helvetica','bold');
    doc.text('Ventas por turno de caja', 14, 16);
    doc.setFontSize(10); doc.setFont('helvetica','normal'); doc.setTextColor(80);
    doc.text(`Período: ${rangeLabel} · ${locName} · ordenado por fecha de inicio`, 14, 23);
    doc.text(`Generado: ${new Date().toLocaleString('es')}`, 14, 28);
    doc.setTextColor(0);
    autoTable(doc, {
      startY: 34,
      head: [[`Inicio`,`Cierre`,`Caja`,`Vendedor`,`Estado`,`Ventas (${baseCode || 'base'})`,'Ventas por moneda','Nº',`Abonos (${baseCode || 'base'})`,`Gastos (${baseCode || 'base'})`,`Esperado (${baseCode || 'base'})`,`Contado (${baseCode || 'base'})`,'Dif.']],
      body: shifts.map(r=>[
        fmtTs(r.opened_at_local),
        r.closed_at ? fmtTs(r.closed_at_local) : '—',
        String(r.pos_name??'—'),
        String(r.user_name??'—'),
        r.closed_at ? 'Cerrado' : 'Abierto',
        moneyBase(Number(r.total??0)),
        shiftBreakdown(r),
        String(Number(r.count??0)),
        moneyBase(Number(r.customer_payments??0)),
        moneyBase(Number(r.expenses??0)),
        r.expected_cash!=null?moneyBase(Number(r.expected_cash)):'—',
        r.closing_cash!=null?moneyBase(Number(r.closing_cash)):'—',
        r.difference!=null?moneyBase(Number(r.difference)):'—',
      ]),
      foot: [['Total','','','',String(shifts.length),moneyBase(totalSales),'',String(totalCount),'','','','',moneyBase(totalDiff)]],
      showFoot: 'lastPage',
      theme: 'striped',
      styles: { fontSize: 7 },
      headStyles: { fillColor: [38, 101, 245], fontSize: 7 },
    });
    doc.save('ventas-por-turno.pdf');
  }

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2"><Clock3 size={15} className="text-brand-400"/> Ventas por turno de caja</h3>
          <p className="text-xs text-[var(--text-tertiary)] mt-0.5">{rangeLabel} · {locName} · ordenados por fecha de inicio del turno</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportExcel} disabled={shifts.length===0} className="btn-secondary flex items-center gap-1.5 text-xs"><Download size={13}/>Excel</button>
          <button onClick={exportPDF} disabled={shifts.length===0} className="btn-secondary flex items-center gap-1.5 text-xs"><FileDown size={13}/>PDF</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-brand-500/30 bg-brand-600/10">
          <span className="text-xs text-[var(--text-tertiary)]">Ventas del período</span>
          <span className="text-sm font-bold text-brand-400">{formatCurrency(totalSales)}</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
          <span className="text-xs text-[var(--text-tertiary)]">Turnos</span>
          <span className="text-sm font-bold text-[var(--text-primary)]">{shifts.length} ({closedCount} cerrados)</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
          <span className="text-xs text-[var(--text-tertiary)]">Tickets</span>
          <span className="text-sm font-bold text-[var(--text-primary)]">{totalCount}</span>
        </div>
        {closedCount > 0 && (
          <div className={cn('flex items-center gap-2 px-3 py-2 rounded-lg border', Math.abs(totalDiff) < 0.005 ? 'border-green-500/30 bg-green-500/10' : 'border-yellow-500/30 bg-yellow-500/10')}>
            <span className="text-xs text-[var(--text-tertiary)]">Diferencia acumulada</span>
            <span className={cn('text-sm font-bold', totalDiff<0?'text-red-400':totalDiff>0?'text-yellow-400':'text-green-400')}>{totalDiff>0?'+':''}{formatCurrency(totalDiff)}</span>
          </div>
        )}
      </div>
      {loadingShifts ? (
        <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin"/></div>
      ) : shifts.length===0 ? (
        <p className="text-center text-[var(--text-tertiary)] py-8 text-sm">Sin turnos en este período</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-[var(--border-primary)]">{['Inicio del turno','Cierre','Caja','Vendedor','Estado','Ventas','Ventas por moneda','Nº','Esperado','Contado','Dif.'].map(h=><th key={h} className={cn('px-3 py-2 text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wide', ['Inicio del turno','Cierre','Caja','Vendedor','Estado'].includes(h)?'text-left':'text-right')}>{h}</th>)}</tr></thead>
            <tbody>{shifts.map(r=>{
              const diff = r.difference!=null?Number(r.difference):null;
              return (
                <tr key={String(r.shift_id)} className="border-b border-[var(--border-primary)] last:border-0 hover:bg-[var(--bg-tertiary)]">
                  <td className="px-3 py-2.5 text-[var(--text-primary)] whitespace-nowrap">{fmtTs(r.opened_at_local)}</td>
                  <td className="px-3 py-2.5 text-[var(--text-secondary)] whitespace-nowrap">{r.closed_at?fmtTs(r.closed_at_local):'—'}</td>
                  <td className="px-3 py-2.5 text-[var(--text-primary)] font-medium">{String(r.pos_name??'—')}</td>
                  <td className="px-3 py-2.5 text-[var(--text-secondary)]">{String(r.user_name??'—')}</td>
                  <td className="px-3 py-2.5">
                    {r.closed_at
                      ? <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-muted)] text-[var(--text-tertiary)] border border-[var(--border-primary)]">Cerrado</span>
                      : <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-green-500/10 text-green-400 border border-green-500/20"><span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"/>Abierto</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right text-brand-400 font-medium">{formatCurrency(Number(r.total??0))}</td>
                  <td className="px-3 py-2.5 text-right text-xs text-[var(--text-secondary)] whitespace-nowrap">{shiftBreakdown(r)}</td>
                  <td className="px-3 py-2.5 text-right text-[var(--text-secondary)]">{String(r.count??0)}</td>
                  <td className="px-3 py-2.5 text-right text-[var(--text-secondary)]">{r.expected_cash!=null?formatCurrency(Number(r.expected_cash)):'—'}</td>
                  <td className="px-3 py-2.5 text-right text-[var(--text-secondary)]">{r.closing_cash!=null?formatCurrency(Number(r.closing_cash)):'—'}</td>
                  <td className={cn('px-3 py-2.5 text-right font-medium',diff==null?'text-[var(--text-tertiary)]':diff<0?'text-red-400':diff>0?'text-yellow-400':'text-green-400')}>
                    {diff!=null?`${diff>0?'+':''}${formatCurrency(diff)}`:'—'}
                  </td>
                </tr>
              );
            })}</tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--border-primary)] bg-[var(--bg-secondary)] font-semibold">
                <td className="px-3 py-2.5 text-[var(--text-primary)]">Total ({shifts.length} turnos)</td>
                <td colSpan={4}/>
                <td className="px-3 py-2.5 text-right text-brand-400">{formatCurrency(totalSales)}</td>
                <td/>
                <td className="px-3 py-2.5 text-right text-[var(--text-primary)]">{totalCount}</td>
                <td colSpan={2}/>
                <td className={cn('px-3 py-2.5 text-right',totalDiff<0?'text-red-400':totalDiff>0?'text-yellow-400':'text-green-400')}>{totalDiff>0?'+':''}{formatCurrency(totalDiff)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
export const dynamic = 'force-dynamic';
import { requireAuth } from '@/lib/auth/session';
import { query, queryOne } from '@/lib/db/mysql';
import { handle, ok, notFound, forbidden } from '@/lib/api-helpers';
import { utcToLocal, utcToDb, nowLocal, nowUtc } from '@/lib/shift-time';
import { computeExpectedCash } from '@/lib/shift-summary';

// ── Reporte del turno de caja ───────────────────────────────────────
// Genera un reporte detallado de un turno (abierto o cerrado) con:
//   - Datos del turno y del vendedor que lo abrió/cerró
//   - Ingresos (ventas, abonos de clientes y movimientos de caja +)
//   - Egresos (gastos y compras de inventario)
//   - Ajustes de inventario (stock_movements tipo 'adjust')
//   - Productos vendidos agrupados durante el turno
//
// Zonas horarias: las ventas se guardan en HORA LOCAL (TIMEZONE) y el
// resto de tablas en UTC. Cada consulta usa la ventana correspondiente.

const r2 = (n: number) => Math.round(n * 100) / 100;

export const GET = handle(async (_req: Request, ctx) => {
  const user = await requireAuth();
  if (user.role !== 'owner' && user.role !== 'admin') {
    return forbidden('Solo el dueño o administrador pueden ver reportes de turnos');
  }

  const { id } = await ctx.params;
  const shift = await queryOne<{
    id: string;
    pos_id: string | null;
    opened_at: string;
    closed_at: string | null;
    opened_at_raw: string;
    closed_at_raw: string | null;
    opening_cash: number;
    closing_cash: number | null;
    expected_cash: number | null;
    difference: number | null;
    closing_cash_by_currency: unknown;
    notes: string | null;
    status: string;
    user_name: string | null;
    closed_by_name: string | null;
    pos_name: string | null;
  }>(
    `SELECT s.*, u.name AS user_name, cu.name AS closed_by_name, p.name AS pos_name,
            DATE_FORMAT(s.opened_at, '%Y-%m-%d %H:%i:%s') AS opened_at_raw,
            DATE_FORMAT(s.closed_at, '%Y-%m-%d %H:%i:%s') AS closed_at_raw
     FROM shifts s
     LEFT JOIN users u ON u.id = s.user_id
     LEFT JOIN users cu ON cu.id = s.closed_by
     LEFT JOIN pos p ON p.id = s.pos_id
     WHERE s.id = ?`,
    [id]
  );

  if (!shift) return notFound('Turno no encontrado');

  const closed = shift.closed_at != null;
  // El typeCast del driver devuelve las fechas como ISO interpretadas en la
  // zona local del proceso, por lo que para calcular las ventanas correctas
  // y devolver fechas exactas usamos los valores CRUDOS de la BD
  // (opened_at_raw / closed_at_raw) que guardan UTC.
  // Ventana en hora LOCAL (ventas/abonos se guardan locales)
  const fromLocal = utcToLocal(shift.opened_at_raw);
  const toLocal = closed ? utcToLocal(shift.closed_at_raw) : nowLocal();
  // Ventana en UTC (shifts/expenses/cash_register se guardan UTC)
  const fromUtc = utcToDb(shift.opened_at_raw);
  const toUtc = closed ? utcToDb(shift.closed_at_raw) : nowUtc();
  // Instantes UTC corregidos para mostrar en el frontend (el typeCast del
  // driver los desplaza por la zona horaria local del proceso)
  const openedAtIso = new Date(shift.opened_at_raw.replace(' ', 'T') + 'Z').toISOString();
  const closedAtIso = closed ? new Date(shift.closed_at_raw!.replace(' ', 'T') + 'Z').toISOString() : null;

  // Moneda base del negocio (para clasificar las ventas sin moneda)
  const baseRows = await query<{ code: string }>("SELECT code FROM currencies WHERE is_base = 1 AND active = 1 LIMIT 1");
  const baseCurrency = baseRows[0]?.code ?? '';

  // ── Ingresos: ventas con sus pagos (no canceladas), SOLO de la caja del turno.
  // Se incluye la moneda de la venta para identificar en qué moneda se cobró.
  // IMPORTANTE: una venta puede tener VARIAS filas de pago (cobro parcial en
  // varias monedas), así que se agrupa por venta para no duplicar el total.
  // El `method` es el único método cuando hay uno; si la venta mezcla métodos
  // (p.ej. efectivo + transferencia) se reporta como 'mixed'.
  const sales = await query<Record<string, unknown>>(
    `SELECT s.id, s.date, s.total, s.status, s.currency_code, s.exchange_rate,
            cur.symbol AS currency_symbol,
            c.name AS customer_name,
            CASE WHEN COUNT(DISTINCT p.method) = 1 THEN MAX(p.method) ELSE 'mixed' END AS method,
            SUM(p.amount_cash) AS amount_cash,
            SUM(p.amount_transfer) AS amount_transfer
     FROM sales s
     JOIN payments p ON p.sale_id = s.id
     LEFT JOIN customers c ON c.id = s.customer_id
     LEFT JOIN currencies cur ON cur.code = s.currency_code
     WHERE s.status != 'cancelled' AND s.date BETWEEN ? AND ? AND s.pos_id = ?
     GROUP BY s.id, s.date, s.total, s.status, s.currency_code, s.exchange_rate, cur.symbol, c.name`,
    [fromLocal, toLocal, shift.pos_id]
  );

  // ── Ingresos: abonos de clientes (guardados en UTC) ──
  // Vinculados a una venta → se atribuyen a la caja de esa venta;
  // abonos sueltos (sin venta) cuentan en todos los turnos.
  // `customer_payments.amount` está en la moneda del abono (`currency_code`) y
  // `exchange_rate` es la tasa congelada (1 moneda = X base). Se devuelven el
  // monto nativo y el equivalente en base para el desglose por moneda.
  const customerPaymentsRaw = await query<Record<string, unknown>>(
    `SELECT cp.id, cp.amount, cp.currency_code, cp.exchange_rate, cp.method, cp.date, cp.notes,
            c.name AS customer_name
     FROM customer_payments cp
     LEFT JOIN customers c ON c.id = cp.customer_id
     LEFT JOIN sales s ON s.id = cp.sale_id
     WHERE cp.date BETWEEN ? AND ? AND (cp.sale_id IS NULL OR s.pos_id = ?)`,
    [fromUtc, toUtc, shift.pos_id]
  );
  const customerPayments = customerPaymentsRaw.map(cp => {
    const rate = Number(cp.exchange_rate ?? 1) || 1;
    const amount = Number(cp.amount ?? 0);
    return {
      ...cp,
      currency_code: cp.currency_code ? String(cp.currency_code) : (baseCurrency || null),
      amount_native: r2(amount),
      amount_base: r2(amount * rate),
    };
  });

  // ── Egresos: gastos (guardados en UTC), SOLO de la caja del turno ──
  // `expenses.amount` ya está en moneda base; el monto nativo vive en
  // `currency_amount` y, en los gastos mixtos multi-moneda, en `mixed_parts`
  // ([{code, amount, rate, method}]). Se devuelve ese desglose por moneda.
  const expensesRaw = await query<Record<string, unknown>>(
    `SELECT e.id, e.description, e.amount, e.payment_method, e.currency_code,
            e.currency_amount, e.exchange_rate, e.mixed_parts, e.date,
            ec.name AS category_name
     FROM expenses e
     LEFT JOIN expense_categories ec ON ec.id = e.category_id
     WHERE e.date BETWEEN ? AND ? AND e.pos_id = ?`,
    [fromUtc, toUtc, shift.pos_id]
  );
  const expenses = expensesRaw.map(e => {
    const amountBase = r2(Number(e.amount ?? 0));
    let parts: { code: string; amount: number }[] = [];
    const rawParts = e.mixed_parts as unknown;
    const partsText = typeof rawParts === 'string' ? rawParts : (rawParts ? JSON.stringify(rawParts) : '');
    if (partsText.trim()) {
      try {
        const parsed = JSON.parse(partsText) as { code?: string | null; amount?: number }[];
        if (Array.isArray(parsed)) {
          parts = parsed.map(p => ({
            code: String(p.code ?? baseCurrency ?? ''),
            amount: r2(Number(p.amount ?? 0)),
          }));
        }
      } catch {
        // Gasto mixto sin desglose válido: se trata como una sola moneda
      }
    }
    if (parts.length === 0) {
      const code = e.currency_code ? String(e.currency_code) : (baseCurrency || '');
      const native = e.currency_amount != null ? r2(Number(e.currency_amount)) : amountBase;
      parts = [{ code, amount: native }];
    }
    return {
      ...e,
      amount_base: amountBase,
      currency_code: parts.length === 1 ? parts[0].code : null,
      amount_native: parts.length === 1 ? parts[0].amount : null,
      currency_breakdown: parts,
    };
  });

  // ── Egresos: compras de inventario (movimientos de caja tipo purchase) ──
  // Se atribuyen al turno cuando tienen shift_id (y a ninguno si son de otra caja).
  const purchases = await query<Record<string, unknown>>(
    `SELECT cr.id, cr.type, cr.cash_amount, cr.transfer_amount, cr.notes, cr.date
     FROM cash_register cr
     WHERE cr.type = 'purchase' AND cr.date BETWEEN ? AND ? AND (cr.shift_id IS NULL OR cr.shift_id = ?)`,
    [fromUtc, toUtc, shift.id]
  );
  // Desglose por moneda de las compras de inventario del turno.
  // `purchases.total_cost` está en base y el precio unitario en la moneda de la
  // compra, así que el monto nativo es cantidad × precio unitario.
  const purchasesByCurrency = (await query<{
    code: string; total_base: number; total_native: number; count: number;
  }>(
    `SELECT COALESCE(NULLIF(currency_code,''), ?) AS code,
            SUM(total_cost) AS total_base,
            SUM(unit_price * quantity) AS total_native,
            COUNT(*) AS count
     FROM purchases
     WHERE created_at BETWEEN ? AND ? AND (pos_id IS NULL OR pos_id = ?)
     GROUP BY code ORDER BY code`,
    [baseCurrency, fromUtc, toUtc, shift.pos_id]
  )).map(r => ({
    code: String(r.code ?? ''),
    total_base: r2(Number(r.total_base ?? 0)),
    total_native: r2(Number(r.total_native ?? 0)),
    count: Number(r.count ?? 0),
  }));

  // ── Movimientos de caja (saldo inicial, ajustes, aportes de capital) ──
  const registerMovements = await query<Record<string, unknown>>(
    `SELECT cr.id, cr.type, cr.cash_amount, cr.transfer_amount, cr.notes, cr.date
     FROM cash_register cr
     WHERE cr.type != 'purchase' AND cr.date BETWEEN ? AND ? AND (cr.shift_id IS NULL OR cr.shift_id = ?)`,
    [fromUtc, toUtc, shift.id]
  );

  // ── Ajustes de inventario ──
  const stockAdjustments = await query<Record<string, unknown>>(
    `SELECT sm.id, sm.quantity, sm.reason, sm.date, p.name AS product_name, u.name AS user_name
     FROM stock_movements sm
     LEFT JOIN products p ON p.id = sm.product_id
     LEFT JOIN users u ON u.id = sm.user_id
     WHERE sm.type = 'adjust' AND sm.date BETWEEN ? AND ?`,
    [fromUtc, toUtc]
  );

  // ── Productos vendidos durante el turno (agrupados) ──
  // Solo ventas completadas: las de crédito no aportaron dinero aún
  // Agrupado por producto Y moneda de la línea: así cada producto conserva sus
  // cantidades e importes nativos por moneda. El total en base se calcula con
  // la tasa congelada de la línea (1 moneda = X base).
  const soldProductRows = await query<Record<string, unknown>>(
    `SELECT p.id, p.name AS product_name, p.unit,
            COALESCE(NULLIF(si.currency_code,''), ?) AS line_currency,
            SUM(si.quantity) AS quantity,
            SUM(si.quantity * si.unit_price) AS total_native,
            SUM(CASE WHEN si.currency_code IS NOT NULL AND si.currency_code <> ''
                     THEN si.quantity * si.unit_price * COALESCE(si.exchange_rate, 1)
                     ELSE si.quantity * si.unit_price END) AS total_base,
            SUM(si.quantity * si.cost) AS total_cost
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     JOIN products p ON p.id = si.product_id
     WHERE s.status = 'completed' AND s.date BETWEEN ? AND ? AND s.pos_id = ?
     GROUP BY p.id, p.name, p.unit, line_currency
     ORDER BY total_base DESC`,
    [baseCurrency, fromLocal, toLocal, shift.pos_id]
  );
  interface SoldProductRow {
    id: string; product_name: string; unit: unknown; quantity: number;
    total_sold: number; total_base: number; total_cost: number;
    currency_breakdown: Record<string, { quantity: number; total: number }>;
  }
  const soldProductsMap = new Map<string, SoldProductRow>();
  for (const r of soldProductRows) {
    const id = String(r.id);
    const code = String(r.line_currency ?? baseCurrency ?? '');
    const entry = soldProductsMap.get(id) ?? {
      id,
      product_name: String(r.product_name ?? ''),
      unit: r.unit ?? null,
      quantity: 0,
      total_sold: 0,
      total_base: 0,
      total_cost: 0,
      currency_breakdown: {},
    };
    entry.quantity = r2(entry.quantity + Number(r.quantity ?? 0));
    entry.total_sold = r2(entry.total_sold + Number(r.total_native ?? 0));
    entry.total_base = r2(entry.total_base + Number(r.total_base ?? 0));
    entry.total_cost = r2(entry.total_cost + Number(r.total_cost ?? 0));
    entry.currency_breakdown[code] = {
      quantity: r2(Number(r.quantity ?? 0)),
      total: r2(Number(r.total_native ?? 0)),
    };
    soldProductsMap.set(id, entry);
  }
  const soldProducts = [...soldProductsMap.values()].sort((a, b) => b.total_base - a.total_base);

  // ── Desglose de ventas por método de pago (misma definición que el
  // registro de auditoría del cierre: ventas no canceladas de la caja) ──
  const paymentBreakdown: Record<string, { count: number; total: number; cash: number; transfer: number }> = {};
  for (const s of sales) {
    const method = String(s.method ?? 'unknown');
    const b = paymentBreakdown[method] ?? { count: 0, total: 0, cash: 0, transfer: 0 };
    b.count += 1;
    b.total = r2(b.total + Number(s.total ?? 0));
    b.cash = r2(b.cash + Number(s.amount_cash ?? 0));
    b.transfer = r2(b.transfer + Number(s.amount_transfer ?? 0));
    paymentBreakdown[method] = b;
  }

  // ── Desglose de ventas completadas por moneda (en qué moneda se vendió) ──
  const salesByCurrency: Record<string, { count: number; total: number }> = {};
  for (const s of completedSalesFallback(sales)) {
    const code = String(s.currency_code ?? '') || baseCurrency || 'BASE';
    const b = salesByCurrency[code] ?? { count: 0, total: 0 };
    b.count += 1;
    b.total = r2(b.total + Number(s.total ?? 0));
    salesByCurrency[code] = b;
  }

  // ── Totales ──
  // Solo ventas completadas (las de crédito pendiente no son ingreso aún)
  const completedSales = sales.filter(s => String(s.status) === 'completed');
  /** Helper para el desglose por moneda (evita TDZ con completedSales). */
  function completedSalesFallback(rows: Record<string, unknown>[]) {
    return rows.filter(s => String(s.status) === 'completed');
  }
  const totalSalesCash = completedSales.reduce((acc, s) => acc + Number(s.amount_cash ?? 0), 0);
  const totalSalesTransfer = completedSales.reduce((acc, s) => acc + Number(s.amount_transfer ?? 0), 0);
  const totalSales = completedSales.reduce((acc, s) => acc + Number(s.total ?? 0), 0);
  // Los abonos pueden venir en monedas distintas: el total se suma en base
  // con la tasa congelada de cada abono.
  const totalCustomerPayments = customerPayments.reduce((acc, cp) => acc + Number(cp.amount_base ?? 0), 0);
  const totalExpenses = expenses.reduce((acc, e) => acc + Number(e.amount_base ?? 0), 0);
  // Las compras se almacenan como negativas en cash_register; Math.abs las
  // convierte en egresos positivos (misma convención que la API de contabilidad).
  const totalPurchases = Math.abs(purchases.reduce((acc, p) => acc + Number(p.cash_amount ?? 0) + Number(p.transfer_amount ?? 0), 0));
  const registerNet = registerMovements.reduce((acc, m) => acc + Number(m.cash_amount ?? 0) + Number(m.transfer_amount ?? 0), 0);

  // Costo de lo vendido (COGS) y ganancia del turno
  const totalCogs = r2(soldProducts.reduce((acc, p) => acc + Number(p.total_cost ?? 0), 0));
  const totalProfit = r2(totalSales - totalCogs);

  const totalIncome = r2(totalSales + totalCustomerPayments + (registerNet > 0 ? registerNet : 0));
  const totalOutcome = r2(totalExpenses + totalPurchases);

  // ── Efectivo esperado por moneda y total en base ──
  // Mismo cálculo que el resumen en vivo y el cierre del turno: así el
  // reporte muestra cuánto se espera de CADA moneda, no solo el total en base.
  const expectedCash = await computeExpectedCash({
    posId: shift.pos_id,
    shiftId: shift.id,
    openingCash: Number(shift.opening_cash),
    fromLocal,
    toLocal,
    fromUtc,
    toUtc,
  });

  // ── Efectivo contado por moneda (declarado al cerrar el turno) ──
  // En turnos cerrados viene de shifts.closing_cash_by_currency (JSON con
  // {code, amount, rate}); en turnos abiertos (reporte en vivo) aún no hay
  // arqueo, así que se muestra el desglose esperado como referencia.
  const rawClosingByCurrency: unknown = shift.closing_cash_by_currency;
  const closingByCurrency: { code: string; amount: number; rate: number }[] | null =
    Array.isArray(rawClosingByCurrency) && rawClosingByCurrency.length > 0
      ? (rawClosingByCurrency as { code: string; amount: number; rate: number }[])
      : null;

  return ok({
    shift: {
      id: shift.id,
      pos_id: shift.pos_id,
      pos_name: shift.pos_name,
      opened_at: openedAtIso,
      closed_at: closedAtIso,
      opening_cash: Number(shift.opening_cash),
      closing_cash: shift.closing_cash != null ? Number(shift.closing_cash) : null,
      expected_cash: shift.expected_cash != null ? Number(shift.expected_cash) : null,
      difference: shift.difference != null ? Number(shift.difference) : null,
      notes: shift.notes,
      status: shift.status,
      user_name: shift.user_name,
      closed_by_name: shift.closed_by_name,
    },
    totals: {
      total_sales: r2(totalSales),
      total_sales_cash: r2(totalSalesCash),
      total_sales_transfer: r2(totalSalesTransfer),
      total_cogs: r2(totalCogs),
      total_profit: totalProfit,
      total_customer_payments: r2(totalCustomerPayments),
      total_expenses: r2(totalExpenses),
      total_purchases: r2(totalPurchases),
      register_net: r2(registerNet),
      total_income: totalIncome,
      total_outcome: totalOutcome,
      net: r2(totalIncome - totalOutcome),
    },
    sales,
    customer_payments: customerPayments,
    expenses,
    purchases,
    register_movements: registerMovements,
    stock_adjustments: stockAdjustments,
    sold_products: soldProducts,
    // Desglose NATIVO por moneda de los bloques del turno
    sold_products_by_currency: (() => {
      const acc: Record<string, number> = {};
      for (const p of soldProducts) {
        for (const [code, v] of Object.entries(p.currency_breakdown)) {
          acc[code] = r2((acc[code] ?? 0) + Number(v.total ?? 0));
        }
      }
      return acc;
    })(),
    customer_payments_by_currency: (() => {
      const acc: Record<string, number> = {};
      for (const cp of customerPayments) {
        const code = String(cp.currency_code ?? baseCurrency ?? '');
        acc[code] = r2((acc[code] ?? 0) + Number(cp.amount_native ?? 0));
      }
      return acc;
    })(),
    expenses_by_currency: (() => {
      const acc: Record<string, number> = {};
      for (const e of expenses) {
        for (const part of e.currency_breakdown) {
          acc[part.code] = r2((acc[part.code] ?? 0) + Number(part.amount ?? 0));
        }
      }
      return acc;
    })(),
    purchases_by_currency: purchasesByCurrency,
    payment_breakdown: paymentBreakdown,
    // Moneda base y desglose de ventas completadas por moneda
    base_currency: baseCurrency || null,
    sales_by_currency: salesByCurrency,
    // Efectivo esperado por moneda (base primero) y su total en moneda base
    expected_cash_by_currency: expectedCash.by_currency,
    expected_cash_base: expectedCash.total_base,
    // Efectivo contado por moneda (declarado al cerrar; null en abiertos)
    closing_cash_by_currency: closingByCurrency,
  });
});

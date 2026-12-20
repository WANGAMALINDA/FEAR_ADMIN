import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../lib/supabase";

type PaymentStatus = "unpaid" | "pending" | "paid" | "refunded";
type ExpenseCategory = "inventory" | "shipping" | "marketing" | "operations" | "other";

interface AnalyticsOrder {
  id: string;
  status: string;
  payment_status: PaymentStatus;
  currency: string;
  total_minor: number;
  created_at: string;
}

interface Expense {
  id: string;
  expense_date: string;
  category: ExpenseCategory;
  description: string;
  amount_minor: number;
  currency: string;
}

interface MonthSummary {
  key: string;
  label: string;
  revenue: number;
  refunds: number;
  expenses: number;
}

const EXPENSE_CATEGORIES: { value: ExpenseCategory; label: string }[] = [
  { value: "inventory", label: "Inventory" },
  { value: "shipping", label: "Shipping" },
  { value: "marketing", label: "Marketing" },
  { value: "operations", label: "Operations" },
  { value: "other", label: "Other" },
];
const PAGE_SIZE = 500;

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function formatCurrency(amountMinor: number, currency = "ZAR") {
  return new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency,
  }).format(amountMinor / 100);
}

function dateInputValue(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return dateInputValue(date);
}

function monthKey(dateValue: string) {
  return dateValue.slice(0, 7);
}

function shiftMonth(value: string, offset: number) {
  const [year, month] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-ZA", { month: "short" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

function nextDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return date.toISOString();
}

async function loadOrders(fromDate: string, toDate: string) {
  const orders: AnalyticsOrder[] = [];
  const client = getSupabaseClient();
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = client
      .from("orders")
      .select("id, status, payment_status, currency, total_minor, created_at")
      .order("created_at", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (fromDate) query = query.gte("created_at", new Date(`${fromDate}T00:00:00`).toISOString());
    if (toDate) query = query.lt("created_at", nextDate(toDate));
    const { data, error } = await query;
    if (error) throw error;
    const page = (data ?? []) as AnalyticsOrder[];
    orders.push(...page);
    if (page.length < PAGE_SIZE) return orders;
  }
}

async function loadExpenses(fromDate: string, toDate: string) {
  const expenses: Expense[] = [];
  const client = getSupabaseClient();
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = client
      .from("business_expenses")
      .select("id, expense_date, category, description, amount_minor, currency")
      .order("expense_date", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);
    if (fromDate) query = query.gte("expense_date", fromDate);
    if (toDate) query = query.lte("expense_date", toDate);
    const { data, error } = await query;
    if (error) throw error;
    const page = (data ?? []) as Expense[];
    expenses.push(...page);
    if (page.length < PAGE_SIZE) return expenses;
  }
}

function Breakdown({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: number; display: string }[];
}) {
  const maximum = Math.max(1, ...rows.map((row) => row.value));
  return (
    <section className="border border-black/10 bg-white p-5">
      <h2 className="text-sm font-semibold">{title}</h2>
      {rows.length ? (
        <ul className="mt-4 space-y-4">
          {rows.map((row) => (
            <li key={row.label}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span>{row.label}</span>
                <span className="font-medium">{row.display}</span>
              </div>
              <div className="mt-2 h-1.5 bg-neutral-100">
                <div
                  className="h-full bg-red-700"
                  style={{ width: `${Math.max(3, (row.value / maximum) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-neutral-500">No data for this period.</p>
      )}
    </section>
  );
}

function MonthlyChart({ months, currency }: { months: MonthSummary[]; currency: string }) {
  const width = 760;
  const height = 270;
  const left = 42;
  const right = 12;
  const top = 14;
  const bottom = 42;
  const chartHeight = height - top - bottom;
  const chartWidth = width - left - right;
  const maxAmount = Math.max(
    1,
    ...months.flatMap((month) => [month.revenue, month.refunds, month.expenses]),
  );
  const groupWidth = chartWidth / Math.max(1, months.length);
  const barWidth = Math.min(18, groupWidth / 5);
  const series = [
    { key: "revenue", color: "#171717" },
    { key: "refunds", color: "#a72525" },
    { key: "expenses", color: "#c5beb4" },
  ] as const;

  return (
    <section className="border border-black/10 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold">Monthly income</h2>
          <p className="mt-1 text-xs text-neutral-500">
            Paid revenue, refunds, and expected expenses by order/expense date
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-neutral-600">
          {series.map((item, index) => (
            <span key={item.key} className="flex items-center gap-1.5">
              <span className="size-2.5" style={{ backgroundColor: item.color }} />
              {["Paid revenue", "Refunds", "Expected expenses"][index]}
            </span>
          ))}
        </div>
      </div>
      {months.length ? (
        <div className="mt-5 overflow-x-auto">
          <svg
            role="img"
            aria-label="Monthly paid revenue, refunds, and expected expenses chart"
            viewBox={`0 0 ${width} ${height}`}
            className="min-w-[560px] w-full"
          >
            <title>Monthly paid revenue, refunds, and expected expenses</title>
            {[0, 0.5, 1].map((fraction) => {
              const y = top + chartHeight * fraction;
              return (
                <g key={fraction}>
                  <line
                    x1={left}
                    y1={y}
                    x2={width - right}
                    y2={y}
                    stroke="#e5e5e5"
                    strokeDasharray={fraction === 1 ? undefined : "3 4"}
                  />
                  <text x={left - 7} y={y + 4} textAnchor="end" fill="#737373" fontSize="10">
                    {formatCurrency(Math.round(maxAmount * (1 - fraction)), currency)}
                  </text>
                </g>
              );
            })}
            {months.map((month, monthIndex) => {
              const groupLeft = left + monthIndex * groupWidth;
              return (
                <g key={month.key}>
                  {series.map((item, seriesIndex) => {
                    const value = month[item.key];
                    const barHeight = (value / maxAmount) * chartHeight;
                    const x =
                      groupLeft +
                      groupWidth / 2 +
                      (seriesIndex - 1) * (barWidth + 2) -
                      barWidth / 2;
                    return (
                      <rect
                        key={item.key}
                        x={x}
                        y={top + chartHeight - barHeight}
                        width={barWidth}
                        height={barHeight}
                        fill={item.color}
                        rx="1"
                      >
                        <title>{`${month.label}: ${item.key} ${formatCurrency(value, currency)}`}</title>
                      </rect>
                    );
                  })}
                  <text
                    x={groupLeft + groupWidth / 2}
                    y={height - 13}
                    textAnchor="middle"
                    fill="#737373"
                    fontSize="10"
                  >
                    {month.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <p className="mt-5 text-sm text-neutral-500">No monthly data for this period.</p>
      )}
    </section>
  );
}

export default function AnalyticsManager() {
  const [orders, setOrders] = useState<AnalyticsOrder[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [fromDate, setFromDate] = useState(() => daysAgo(29));
  const [toDate, setToDate] = useState(() => dateInputValue(new Date()));
  const [quickRange, setQuickRange] = useState("30");
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState("");
  const [currencyFilter, setCurrencyFilter] = useState("ZAR");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expenseDate, setExpenseDate] = useState(() => dateInputValue(new Date()));
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>("operations");
  const [expenseCurrency, setExpenseCurrency] = useState("ZAR");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (fromDate && toDate && fromDate > toDate) {
      setError("The start date must be on or before the end date.");
      setLoading(false);
      setOrders([]);
      setExpenses([]);
      return;
    }

    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [loadedOrders, loadedExpenses] = await Promise.all([
          loadOrders(fromDate, toDate),
          loadExpenses(fromDate, toDate),
        ]);
        if (active) {
          setOrders(loadedOrders);
          setExpenses(loadedExpenses);
        }
      } catch (requestError) {
        if (active) {
          setError(messageOf(requestError));
          setOrders([]);
          setExpenses([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [fromDate, toDate, refreshKey]);

  const filteredExpenses = useMemo(
    () =>
      expenses.filter(
        (expense) =>
          expense.currency === currencyFilter &&
          (!expenseCategoryFilter || expense.category === expenseCategoryFilter),
      ),
    [expenses, expenseCategoryFilter, currencyFilter],
  );
  const filteredOrders = useMemo(
    () => orders.filter((order) => order.currency === currencyFilter),
    [orders, currencyFilter],
  );
  const availableCurrencies = Array.from(
    new Set([
      "ZAR",
      ...orders.map((order) => order.currency),
      ...expenses.map((expense) => expense.currency),
    ]),
  ).sort();
  const paidRevenue = filteredOrders
    .filter((order) => order.payment_status === "paid")
    .reduce((sum, order) => sum + order.total_minor, 0);
  const refunds = filteredOrders
    .filter((order) => order.payment_status === "refunded")
    .reduce((sum, order) => sum + order.total_minor, 0);
  const pendingRevenue = filteredOrders
    .filter((order) => order.payment_status === "pending" || order.payment_status === "unpaid")
    .reduce((sum, order) => sum + order.total_minor, 0);
  const expectedExpenses = filteredExpenses.reduce(
    (sum, expense) => sum + expense.amount_minor,
    0,
  );
  const netAfterExpenses = paidRevenue - refunds - expectedExpenses;
  const monthlyData = useMemo(() => {
    const today = dateInputValue(new Date());
    const endMonth = monthKey(toDate || today);
    const earliestMonth = monthKey(fromDate || shiftMonth(endMonth, -11));
    const startMonth =
      shiftMonth(earliestMonth, 11) < endMonth ? shiftMonth(endMonth, -11) : earliestMonth;
    const keys: string[] = [];
    for (let key = startMonth; key <= endMonth; key = shiftMonth(key, 1)) {
      keys.push(key);
    }
    return keys.map((key) => {
      const monthOrders = filteredOrders.filter((order) => monthKey(order.created_at) === key);
      const monthExpenses = filteredExpenses.filter(
        (expense) => monthKey(expense.expense_date) === key,
      );
      return {
        key,
        label: monthLabel(key),
        revenue: monthOrders
          .filter((order) => order.payment_status === "paid")
          .reduce((sum, order) => sum + order.total_minor, 0),
        refunds: monthOrders
          .filter((order) => order.payment_status === "refunded")
          .reduce((sum, order) => sum + order.total_minor, 0),
        expenses: monthExpenses.reduce((sum, expense) => sum + expense.amount_minor, 0),
      } satisfies MonthSummary;
    });
  }, [filteredOrders, filteredExpenses, fromDate, toDate]);

  const orderStatusRows = Array.from(
    filteredOrders.reduce((counts, order) => {
      counts.set(order.status, (counts.get(order.status) ?? 0) + 1);
      return counts;
    }, new Map<string, number>()),
  )
    .sort((first, second) => second[1] - first[1])
    .map(([label, count]) => ({ label: label.replaceAll("_", " "), value: count, display: `${count}` }));
  const expenseBreakdownRows = EXPENSE_CATEGORIES.map((category) => {
    const value = filteredExpenses
      .filter((expense) => expense.category === category.value)
      .reduce((sum, expense) => sum + expense.amount_minor, 0);
    return {
      label: category.label,
      value,
      display: formatCurrency(value, currencyFilter),
    };
  }).filter((row) => row.value > 0);

  const resetExpenseForm = () => {
    setEditingId(null);
    setExpenseDate(dateInputValue(new Date()));
    setExpenseCategory("operations");
    setExpenseCurrency("ZAR");
    setDescription("");
    setAmount("");
  };

  const saveExpense = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    const amountValue = Number(amount);
    const amountMinor = Math.round(amountValue * 100);
    if (!Number.isFinite(amountValue) || amountMinor <= 0 || !Number.isSafeInteger(amountMinor)) {
      setError("Enter a valid expense amount greater than zero.");
      return;
    }

    setSaving(true);
    try {
      const client = getSupabaseClient();
      const record = {
        expense_date: expenseDate,
        category: expenseCategory,
        description: description.trim(),
        amount_minor: amountMinor,
        currency: expenseCurrency,
      };
      const result = editingId
        ? await client.from("business_expenses").update(record).eq("id", editingId)
        : await client.from("business_expenses").insert(record);
      if (result.error) throw result.error;
      setNotice(editingId ? "Expense updated." : "Expense recorded.");
      resetExpenseForm();
      setRefreshKey((current) => current + 1);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setSaving(false);
    }
  };

  const editExpense = (expense: Expense) => {
    setEditingId(expense.id);
    setExpenseDate(expense.expense_date);
    setExpenseCategory(expense.category);
    setExpenseCurrency(expense.currency);
    setDescription(expense.description);
    setAmount((expense.amount_minor / 100).toFixed(2));
    setNotice("");
    setError("");
  };

  const deleteExpense = async (expense: Expense) => {
    if (!window.confirm(`Delete the expense “${expense.description}”?`)) return;
    setDeletingId(expense.id);
    setError("");
    setNotice("");
    try {
      const { error: deleteError } = await getSupabaseClient()
        .from("business_expenses")
        .delete()
        .eq("id", expense.id);
      if (deleteError) throw deleteError;
      if (editingId === expense.id) resetExpenseForm();
      setNotice("Expense deleted.");
      setRefreshKey((current) => current + 1);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setDeletingId(null);
    }
  };

  const changePeriod = (period: string) => {
    setQuickRange(period);
    if (period === "custom") return;
    const today = dateInputValue(new Date());
    setToDate(period === "all" ? "" : today);
    if (period === "30") setFromDate(daysAgo(29));
    else if (period === "90") setFromDate(daysAgo(89));
    else if (period === "year") setFromDate(`${today.slice(0, 4)}-01-01`);
    else if (period === "all") setFromDate("");
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-700">
            Business overview
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Analytics</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Revenue and recorded expected expenses from your store data.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRefreshKey((current) => current + 1)}
          className="text-sm font-semibold underline underline-offset-4"
        >
          Refresh data
        </button>
      </header>

      <div className="grid gap-3 border border-black/10 bg-white p-4 sm:grid-cols-2 sm:items-end lg:grid-cols-[180px_1fr_1fr_190px_120px]">
        <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
          Quick range
          <select
            value={quickRange}
            onChange={(event) => changePeriod(event.target.value)}
            className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
          >
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="year">Year to date</option>
            <option value="all">All time</option>
            <option value="custom">Custom range</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
          From
          <input
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(event) => {
              setFromDate(event.target.value);
              setQuickRange("custom");
            }}
            className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
          />
        </label>
        <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
          To
          <input
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(event) => {
              setToDate(event.target.value);
              setQuickRange("custom");
            }}
            className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
          />
        </label>
        <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
          Expense category
          <select
            value={expenseCategoryFilter}
            onChange={(event) => setExpenseCategoryFilter(event.target.value)}
            className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
          >
            <option value="">All categories</option>
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
          Currency
          <select
            value={currencyFilter}
            onChange={(event) => setCurrencyFilter(event.target.value)}
            className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
          >
            {availableCurrencies.map((currency) => (
              <option key={currency} value={currency}>
                {currency}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="border border-red-200 bg-white p-4 text-sm text-red-800">
          {error}
          {error.includes("business_expenses") && (
            <span>
              {" "}
              Apply the analytics expense-ledger migration described in the admin README.
            </span>
          )}
        </p>
      )}
      {notice && (
        <p role="status" className="border border-green-200 bg-white p-4 text-sm text-green-800">
          {notice}
        </p>
      )}
      {loading ? (
        <p role="status" className="text-sm text-neutral-600">
          Loading analytics…
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Paid revenue", value: formatCurrency(paidRevenue, currencyFilter) },
              { label: "Refunds", value: formatCurrency(refunds, currencyFilter) },
              { label: "Expected expenses", value: formatCurrency(expectedExpenses, currencyFilter) },
              {
                label: "Net after expenses",
                value: formatCurrency(netAfterExpenses, currencyFilter),
                note: "Paid revenue less refunds and recorded expected expenses",
              },
            ].map((metric) => (
              <article key={metric.label} className="border border-black/10 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  {metric.label}
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight">{metric.value}</p>
                {metric.note && <p className="mt-2 text-xs leading-5 text-neutral-500">{metric.note}</p>}
              </article>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: "Orders in range", value: filteredOrders.length.toLocaleString("en-ZA") },
              { label: "Pending collection", value: formatCurrency(pendingRevenue, currencyFilter) },
              { label: "Expense entries", value: filteredExpenses.length.toLocaleString("en-ZA") },
            ].map((metric) => (
              <article key={metric.label} className="border border-black/10 bg-white p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  {metric.label}
                </p>
                <p className="mt-1 text-xl font-semibold">{metric.value}</p>
              </article>
            ))}
          </div>

          <MonthlyChart months={monthlyData} currency={currencyFilter} />

          <div className="grid gap-4 lg:grid-cols-2">
            <Breakdown title="Orders by status" rows={orderStatusRows} />
            <Breakdown title="Expected expenses by category" rows={expenseBreakdownRows} />
          </div>

          <section className="grid gap-5 border border-black/10 bg-white p-5 sm:p-6 lg:grid-cols-[minmax(260px,0.8fr)_1.2fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-red-700">
                Expense ledger
              </p>
              <h2 className="mt-2 text-xl font-semibold">
                {editingId ? "Edit expected expense" : "Record expected expense"}
              </h2>
              <p className="mt-1 text-sm leading-5 text-neutral-600">
                Record planned or recurring costs. These amounts are estimates, not verified accounting expenses.
              </p>
              <form onSubmit={saveExpense} className="mt-5 grid gap-3">
                <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
                  Date
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(event) => setExpenseDate(event.target.value)}
                    className="min-h-11 border border-neutral-300 px-3 text-sm font-normal text-neutral-900"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
                  Category
                  <select
                    value={expenseCategory}
                    onChange={(event) => setExpenseCategory(event.target.value as ExpenseCategory)}
                    className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
                  >
                    {EXPENSE_CATEGORIES.map((category) => (
                      <option key={category.value} value={category.value}>
                        {category.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
                  Description
                  <input
                    required
                    maxLength={200}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    className="min-h-11 border border-neutral-300 px-3 text-sm font-normal text-neutral-900"
                    placeholder="e.g. Monthly packaging order"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
                  Amount ({expenseCurrency})
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    className="min-h-11 border border-neutral-300 px-3 text-sm font-normal text-neutral-900"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
                  Currency
                  <select
                    value={expenseCurrency}
                    onChange={(event) => setExpenseCurrency(event.target.value)}
                    className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
                  >
                    {availableCurrencies.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-11 bg-neutral-950 px-4 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {saving ? "Saving…" : editingId ? "Save changes" : "Add expense"}
                  </button>
                  {editingId && (
                    <button
                      type="button"
                      onClick={resetExpenseForm}
                      className="min-h-11 border border-neutral-300 px-4 text-sm font-semibold"
                    >
                      Cancel edit
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">Recorded expected expenses</h3>
                  <p className="mt-1 text-sm text-neutral-600">
                    {filteredExpenses.length} item{filteredExpenses.length === 1 ? "" : "s"} ·{" "}
                    {formatCurrency(expectedExpenses, currencyFilter)}
                  </p>
                </div>
              </div>
              {filteredExpenses.length ? (
                <div className="mt-4 overflow-x-auto border border-black/10">
                  <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                    <thead className="bg-neutral-100 text-xs uppercase tracking-wide text-neutral-600">
                      <tr>
                        <th scope="col" className="px-3 py-3 font-semibold">Date / description</th>
                        <th scope="col" className="px-3 py-3 font-semibold">Category</th>
                        <th scope="col" className="px-3 py-3 text-right font-semibold">Amount</th>
                        <th scope="col" className="px-3 py-3"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/10">
                      {filteredExpenses.map((expense) => (
                        <tr key={expense.id}>
                          <td className="px-3 py-3">
                            <p className="font-medium">{expense.expense_date}</p>
                            <p className="mt-1 text-xs text-neutral-500">{expense.description}</p>
                          </td>
                          <td className="px-3 py-3 capitalize">{expense.category}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-medium">
                            {formatCurrency(expense.amount_minor, expense.currency)}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex justify-end gap-3">
                              <button
                                type="button"
                                onClick={() => editExpense(expense)}
                                className="text-xs font-semibold underline underline-offset-2"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteExpense(expense)}
                                disabled={deletingId === expense.id}
                                className="text-xs font-semibold text-red-700 underline underline-offset-2 disabled:opacity-50"
                              >
                                {deletingId === expense.id ? "Deleting…" : "Delete"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-4 border border-black/10 bg-[#f3f1ed] p-5 text-sm text-neutral-600">
                  No expected expenses are recorded for this date range and category.
                </p>
              )}
            </div>
          </section>

          <p className="text-xs leading-5 text-neutral-500">
            Revenue uses orders marked paid. Refunds use orders marked refunded; pending and unpaid orders are shown separately. Monthly sales are grouped by order creation date because payment dates are not stored. “Net after expenses” subtracts recorded expected expenses and refunds, and should not be treated as accounting profit. Amounts are filtered to {currencyFilter}.
          </p>
        </>
      )}
    </section>
  );
}

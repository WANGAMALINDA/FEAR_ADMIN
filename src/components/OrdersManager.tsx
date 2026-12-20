import { useEffect, useState } from "react";
import { getSupabaseClient } from "../lib/supabase";

type OrderStatus =
  | "pending"
  | "contacted"
  | "confirmed"
  | "processing"
  | "packed"
  | "shipped"
  | "out_for_delivery"
  | "delivered"
  | "fulfilled"
  | "cancelled";

type PaymentStatus = "unpaid" | "pending" | "paid" | "refunded";

interface Order {
  id: string;
  order_number: number;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  customer_notes: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  currency: string;
  subtotal_minor: number;
  delivery_fee_minor: number;
  total_minor: number;
  created_at: string;
  order_items: {
    id: string;
    product_name: string;
    colorway: string;
    size: string;
    quantity: number;
    unit_price_minor: number;
    line_total_minor: number;
  }[];
  order_status_events: {
    id: number;
    status: OrderStatus;
    public_message: string | null;
    created_at: string;
  }[];
}

const ORDER_STATUSES: { value: OrderStatus; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "contacted", label: "Contacted" },
  { value: "confirmed", label: "Confirmed" },
  { value: "processing", label: "Processing" },
  { value: "packed", label: "Packed" },
  { value: "shipped", label: "Shipped" },
  { value: "out_for_delivery", label: "Out for delivery" },
  { value: "delivered", label: "Delivered" },
  { value: "fulfilled", label: "Fulfilled" },
  { value: "cancelled", label: "Cancelled" },
];

const PAYMENT_STATUSES: { value: PaymentStatus; label: string }[] = [
  { value: "unpaid", label: "Unpaid" },
  { value: "pending", label: "Pending" },
  { value: "paid", label: "Paid" },
  { value: "refunded", label: "Refunded" },
];

const PAGE_SIZE = 7;

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function formatPrice(amountMinor: number, currency: string) {
  return new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency,
  }).format(amountMinor / 100);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function OrderCard({
  order,
  onChanged,
}: {
  order: Order;
  onChanged: () => void;
}) {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(order.payment_status);
  const [publicMessage, setPublicMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setStatus(order.status);
    setPaymentStatus(order.payment_status);
  }, [order.status, order.payment_status]);

  const updateStatus = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: rpcError } = await getSupabaseClient().rpc(
        "admin_update_order_status",
        {
          p_order_id: order.id,
          p_status: status,
          p_public_message: publicMessage.trim() || null,
        },
      );
      if (rpcError) throw rpcError;
      setPublicMessage("");
      setNotice("Order status updated.");
      onChanged();
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBusy(false);
    }
  };

  const updatePaymentStatus = async (nextStatus: PaymentStatus) => {
    const previousStatus = paymentStatus;
    setPaymentStatus(nextStatus);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: updateError } = await getSupabaseClient()
        .from("orders")
        .update({ payment_status: nextStatus })
        .eq("id", order.id);
      if (updateError) throw updateError;
      setNotice("Payment status updated.");
      onChanged();
    } catch (requestError) {
      setPaymentStatus(previousStatus);
      setError(messageOf(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="border border-black/10 bg-white">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-black/10 p-5">
        <div>
          <h2 className="text-lg font-semibold">Order #{order.order_number}</h2>
          <p className="mt-1 text-xs text-neutral-500">{formatDate(order.created_at)}</p>
        </div>
        <p className="text-lg font-semibold">
          {formatPrice(order.total_minor, order.currency)}
        </p>
      </header>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        <section>
          <h3 className="text-sm font-semibold">Customer and delivery</h3>
          <dl className="mt-3 grid gap-2 text-sm">
            <div>
              <dt className="inline text-neutral-500">Name: </dt>
              <dd className="inline">{order.customer_name}</dd>
            </div>
            <div>
              <dt className="inline text-neutral-500">Phone: </dt>
              <dd className="inline">
                <a className="underline underline-offset-2" href={`tel:${order.customer_phone}`}>
                  {order.customer_phone}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-neutral-500">Delivery address</dt>
              <dd className="mt-1 whitespace-pre-wrap">{order.delivery_address}</dd>
            </div>
            {order.customer_notes && (
              <div>
                <dt className="text-neutral-500">Customer notes</dt>
                <dd className="mt-1 whitespace-pre-wrap">{order.customer_notes}</dd>
              </div>
            )}
          </dl>
        </section>

        <section>
          <h3 className="text-sm font-semibold">Items</h3>
          <ul className="mt-3 divide-y divide-black/10 text-sm">
            {order.order_items.map((item) => (
              <li key={item.id} className="flex justify-between gap-4 py-2">
                <span>
                  {item.product_name} · {item.colorway} · {item.size} × {item.quantity}
                </span>
                <span className="shrink-0">
                  {formatPrice(item.line_total_minor, order.currency)}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 text-right text-xs text-neutral-600">
            <div className="flex justify-between gap-3">
              <dt>Subtotal</dt>
              <dd>{formatPrice(order.subtotal_minor, order.currency)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Delivery</dt>
              <dd>{formatPrice(order.delivery_fee_minor, order.currency)}</dd>
            </div>
          </dl>
        </section>

        <section className="grid content-start gap-4 lg:col-span-2 lg:grid-cols-2">
          <div className="grid gap-3">
            <h3 className="text-sm font-semibold">Order status</h3>
            <label className="grid gap-2 text-sm">
              Status
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value as OrderStatus)}
                disabled={busy}
                className="min-h-11 border border-neutral-300 bg-white px-3"
              >
                {ORDER_STATUSES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-2 text-sm">
              Customer-facing tracking message (optional)
              <textarea
                rows={2}
                maxLength={500}
                value={publicMessage}
                onChange={(event) => setPublicMessage(event.target.value)}
                disabled={busy}
                placeholder="Add a short delivery update"
                className="border border-neutral-300 px-3 py-2"
              />
            </label>
            <button
              type="button"
              onClick={() => void updateStatus()}
              disabled={busy || status === order.status}
              className="min-h-11 justify-self-start bg-neutral-950 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save order status
            </button>
          </div>

          <div className="grid content-start gap-3">
            <h3 className="text-sm font-semibold">Payment</h3>
            <label className="grid gap-2 text-sm">
              Payment status
              <select
                value={paymentStatus}
                onChange={(event) =>
                  void updatePaymentStatus(event.target.value as PaymentStatus)
                }
                disabled={busy}
                className="min-h-11 border border-neutral-300 bg-white px-3"
              >
                {PAYMENT_STATUSES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-xs leading-5 text-neutral-500">
              Record payment changes only after confirming them with the payment provider.
            </p>
          </div>
        </section>

        {error && (
          <p role="alert" className="text-sm text-red-700 lg:col-span-2">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-green-800 lg:col-span-2">
            {notice}
          </p>
        )}
        {order.order_status_events.length > 0 && (
          <section className="lg:col-span-2">
            <h3 className="text-sm font-semibold">Status history</h3>
            <ol className="mt-2 space-y-2 text-xs text-neutral-600">
              {order.order_status_events.map((event) => (
                <li key={event.id}>
                  <span className="font-medium text-neutral-800">
                    {ORDER_STATUSES.find((item) => item.value === event.status)?.label ??
                      event.status}
                  </span>{" "}
                  · {formatDate(event.created_at)}
                  {event.public_message && <p className="mt-1">{event.public_message}</p>}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </article>
  );
}

export default function OrdersManager() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadOrders = async () => {
      setLoading(true);
      setError("");
      try {
        const { data, error: queryError } = await getSupabaseClient()
          .from("orders")
          .select(
            "id, order_number, customer_name, customer_phone, delivery_address, customer_notes, status, payment_status, currency, subtotal_minor, delivery_fee_minor, total_minor, created_at, order_items(id, product_name, colorway, size, quantity, unit_price_minor, line_total_minor), order_status_events(id, status, public_message, created_at)",
          )
          .order("created_at", { ascending: false });
        if (queryError) throw queryError;
        if (active) {
          const sortedOrders = (data ?? []) as Order[];
          for (const order of sortedOrders) {
            order.order_status_events.sort(
              (first, second) =>
                new Date(second.created_at).getTime() - new Date(first.created_at).getTime(),
            );
          }
          setOrders(sortedOrders);
        }
      } catch (requestError) {
        if (active) {
          setError(messageOf(requestError));
          setOrders([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadOrders();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!selectedOrderId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedOrderId(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedOrderId]);

  const normalizedSearch = search.trim().toLowerCase();
  const filteredOrders = orders.filter((order) => {
    const matchesSearch =
      !normalizedSearch ||
      [String(order.order_number), order.id, order.customer_name, order.customer_phone]
        .some((value) => value.toLowerCase().includes(normalizedSearch));
    return (
      matchesSearch &&
      (!statusFilter || order.status === statusFilter) &&
      (!paymentFilter || order.payment_status === paymentFilter)
    );
  });
  const pageCount = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleOrders = filteredOrders.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const selectedOrder = orders.find((order) => order.id === selectedOrderId);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-700">
            Fulfillment
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Orders</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Process orders and keep customers informed about their delivery.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRefreshKey((current) => current + 1)}
          className="text-sm font-semibold underline underline-offset-4"
        >
          Refresh orders
        </button>
      </div>

      {error && (
        <p role="alert" className="border border-red-200 bg-white p-4 text-sm text-red-800">
          Orders could not be loaded: {error}
        </p>
      )}
      {loading ? (
        <p role="status" className="text-sm text-neutral-600">
          Loading orders…
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px_190px]">
            <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
              Search orders
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Order ID, name, or phone"
                className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
              />
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
              Order status
              <select
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setPage(1);
                }}
                className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
              >
                <option value="">All statuses</option>
                {ORDER_STATUSES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
              Payment status
              <select
                value={paymentFilter}
                onChange={(event) => {
                  setPaymentFilter(event.target.value);
                  setPage(1);
                }}
                className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
              >
                <option value="">All payment statuses</option>
                {PAYMENT_STATUSES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {filteredOrders.length > 0 ? (
            <>
              <div className="overflow-x-auto border border-black/10 bg-white">
                <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                  <thead className="bg-neutral-100 text-xs uppercase tracking-wide text-neutral-600">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">Order ID</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Name</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Phone</th>
                      <th scope="col" className="px-4 py-3 text-right font-semibold">Total</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Order status</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Payment status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/10">
                    {visibleOrders.map((order) => (
                      <tr
                        key={order.id}
                        tabIndex={0}
                        onClick={() => setSelectedOrderId(order.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedOrderId(order.id);
                          }
                        }}
                        className="cursor-pointer hover:bg-neutral-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-red-700"
                        aria-label={`View order ${order.order_number} for ${order.customer_name}`}
                      >
                        <td className="whitespace-nowrap px-4 py-4 font-semibold">
                          #{order.order_number}
                        </td>
                        <td className="px-4 py-4">{order.customer_name}</td>
                        <td className="whitespace-nowrap px-4 py-4">{order.customer_phone}</td>
                        <td className="whitespace-nowrap px-4 py-4 text-right font-medium">
                          {formatPrice(order.total_minor, order.currency)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4">
                          {ORDER_STATUSES.find((item) => item.value === order.status)?.label ??
                            order.status}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 capitalize">
                          {order.payment_status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-neutral-600">
                <p>
                  Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(currentPage * PAGE_SIZE, filteredOrders.length)} of{" "}
                  {filteredOrders.length} orders
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={currentPage === 1}
                    className="min-h-10 border border-neutral-300 bg-white px-3 font-semibold text-neutral-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="px-2">
                    {currentPage} / {pageCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                    disabled={currentPage === pageCount}
                    className="min-h-10 border border-neutral-300 bg-white px-3 font-semibold text-neutral-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          ) : (
            <p className="border border-black/10 bg-white p-5 text-sm text-neutral-600">
              {orders.length ? "No orders match your search and filters." : "No orders found."}
            </p>
          )}
        </div>
      )}

      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4 sm:p-8"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedOrderId(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-dialog-title"
            className="my-auto w-full max-w-4xl bg-[#f3f1ed] shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-black/10 bg-white px-5 py-4">
              <h2 id="order-dialog-title" className="text-lg font-semibold">
                Order #{selectedOrder.order_number}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                aria-label="Close order details"
                className="grid size-10 place-items-center text-2xl leading-none text-neutral-600 hover:bg-neutral-100"
              >
                ×
              </button>
            </header>
            <div className="max-h-[calc(100vh-8rem)] overflow-y-auto p-4 sm:p-6">
              <OrderCard
                order={selectedOrder}
                onChanged={() => setRefreshKey((current) => current + 1)}
              />
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

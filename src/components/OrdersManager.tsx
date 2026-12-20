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
      ) : orders.length > 0 ? (
        <div className="space-y-4">
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              onChanged={() => setRefreshKey((current) => current + 1)}
            />
          ))}
        </div>
      ) : (
        !error && (
          <p className="border border-black/10 bg-white p-5 text-sm text-neutral-600">
            No orders found.
          </p>
        )
      )}
    </section>
  );
}

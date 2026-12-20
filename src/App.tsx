import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import AnalyticsManager from "./components/AnalyticsManager";
import OrdersManager from "./components/OrdersManager";
import ProductsManager from "./components/ProductsManager";
import { getSupabaseClient, isAdminUser, supabase } from "./lib/supabase";

type Section = "analytics" | "orders" | "products";

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { error: signInError } = await getSupabaseClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) throw signInError;
    } catch (signInError) {
      setError(messageOf(signInError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center px-5 py-12">
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-5 border border-black/10 bg-white p-7 shadow-sm sm:p-9"
      >
        <p className="text-xs font-bold uppercase tracking-[0.24em] text-red-700">
          FEAR / Operations
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">Admin sign in</h1>
        <p className="text-sm leading-6 text-neutral-600">
          Use an account provisioned with the FEAR admin role.
        </p>
        <label className="grid gap-2 text-sm font-medium">
          Email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="min-h-11 border border-neutral-300 px-3"
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="min-h-11 border border-neutral-300 px-3"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="min-h-12 w-full bg-neutral-950 px-5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

function AccessDenied() {
  const [error, setError] = useState("");

  const signOut = async () => {
    const { error: signOutError } = await getSupabaseClient().auth.signOut();
    if (signOutError) setError(signOutError.message);
  };

  return (
    <main className="grid min-h-screen place-items-center px-5">
      <div className="max-w-lg border border-red-200 bg-white p-7">
        <h1 className="text-xl font-semibold">Admin access required</h1>
        <p className="mt-2 text-sm text-neutral-600">
          This account does not have the FEAR admin role. Ask a project administrator to provision access.
        </p>
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-5 text-sm font-semibold underline underline-offset-4"
        >
          Sign out
        </button>
      </div>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [section, setSection] = useState<Section>("orders");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const client = supabase;
    const loadSession = async () => {
      try {
        const { data, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        if (active) setSession(data.session);
      } catch (sessionError) {
        if (active) setError(messageOf(sessionError));
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadSession();
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        setError("");
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (!supabase) {
    return (
      <main className="grid min-h-screen place-items-center px-5">
        <p role="alert" className="max-w-lg border border-red-200 bg-white p-6 text-sm text-red-800">
          Admin portal configuration is missing. Set the Supabase project URL and publishable key.
        </p>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center text-sm text-neutral-600" role="status">
        Checking your session…
      </main>
    );
  }

  if (!session) return <SignIn />;

  if (!isAdminUser(session.user.app_metadata.role)) {
    return <AccessDenied />;
  }

  const signOut = async () => {
    const { error: signOutError } = await getSupabaseClient().auth.signOut();
    if (signOutError) setError(signOutError.message);
  };

  return (
    <div className="min-h-screen">
      <header className="border-b border-black/10 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-5 py-4 sm:px-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-red-700">
              FEAR.
            </p>
            <p className="mt-1 text-xs text-neutral-500">Store administration</p>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden text-sm text-neutral-600 sm:inline">
              {session.user.email}
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="text-sm font-semibold underline underline-offset-4"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-8 sm:px-8 lg:grid-cols-[220px_1fr] lg:py-12">
        <nav aria-label="Admin sections" className="flex gap-2 lg:flex-col">
          {(["analytics", "orders", "products"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setSection(item)}
              aria-current={section === item ? "page" : undefined}
              className={`px-4 py-3 text-left text-sm font-semibold capitalize ${
                section === item
                  ? "bg-neutral-950 text-white"
                  : "bg-white text-neutral-700 hover:bg-neutral-100"
              }`}
            >
              {item}
            </button>
          ))}
        </nav>

        <main className="min-w-0">
          {error && (
            <p role="alert" className="mb-5 border border-red-200 bg-white p-4 text-sm text-red-800">
              {error}
            </p>
          )}
          {section === "analytics" ? (
            <AnalyticsManager />
          ) : section === "orders" ? (
            <OrdersManager />
          ) : (
            <ProductsManager />
          )}
        </main>
      </div>
    </div>
  );
}

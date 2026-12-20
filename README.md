# FEAR Admin

Static administration portal for the FEAR Supabase project. It uses the
Supabase publishable key in the browser; all privileged reads and writes are
restricted by the existing `public.is_store_admin()` RLS policies and checked
again by admin RPC functions. Never put a Supabase service-role key in this
project, GitHub variables, or browser code.

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Install dependencies with `npm ci`.
4. Start with `npm run dev`.

The admin portal requires a Supabase Auth account whose **app metadata** has
`role: "admin"`. Set that claim using a trusted Supabase admin mechanism; never
use editable user metadata or let the portal assign roles to itself.

## Database setup

The portal relies on FEAR's existing product, collection, order, and storage
tables plus their admin RLS policies. Apply
`../FEAR/fear/supabase/migrations/20261220194000_admin_create_product.sql`
to the FEAR Supabase project to create the checked, atomic product-creation RPC.
The storefront reads active products from those same tables, so newly created
products appear in the customer catalog once they have an active variant and
front image.

The analytics page also requires
`../FEAR/fear/supabase/migrations/20261220203000_admin_analytics_expenses.sql`.
It creates an admin-only expense ledger used for expected-expense and net-income
estimates. Revenue is calculated from order payment statuses; estimated net
income is not accounting profit.

## GitHub Pages

Create a public GitHub repository named `FEAR_Admin`, push this project to its
`main` branch, then add these repository **Actions variables**:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

In the repository settings, set Pages deployment to **GitHub Actions**. The
workflow publishes the app at `https://wangamalinda.github.io/FEAR_ADMIN/`.
These values are public build-time configuration; do not set a service-role
key as either variable.

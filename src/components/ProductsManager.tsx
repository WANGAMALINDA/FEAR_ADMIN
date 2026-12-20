import { useEffect, useRef, useState, type FormEvent } from "react";
import { getSupabaseClient } from "../lib/supabase";

type Size = "S" | "M" | "L" | "XL";

interface Category {
  slug: string;
  name: string;
}

interface ProductRow {
  slug: string;
  name: string;
  category_slug: string;
  colorway: string;
  description: string;
  is_active: boolean;
  front_image_path: string | null;
  back_image_path: string | null;
  product_variants: {
    size: Size;
    price_minor: number;
    stock_quantity: number | null;
  }[];
}

const SIZES: Size[] = ["S", "M", "L", "XL"];
const PRODUCTS_PAGE_SIZE = 9;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function makeSlug(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
}

function formatPrice(amountMinor: number) {
  return new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
  }).format(amountMinor / 100);
}

async function uploadProductImage(file: File, slug: string) {
  if (!IMAGE_TYPES.has(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("Each product image must be 5 MB or smaller.");
  }

  const extension = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
  const path = `products/${slug}/${crypto.randomUUID()}.${extension}`;
  const { error } = await getSupabaseClient()
    .storage.from("product-images")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export default function ProductsManager() {
  const formRef = useRef<HTMLFormElement>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [categorySlug, setCategorySlug] = useState("");
  const [colorway, setColorway] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [sizes, setSizes] = useState<Size[]>(["S", "M", "L", "XL"]);
  const [stock, setStock] = useState("");
  const [frontImage, setFrontImage] = useState<File | null>(null);
  const [backImage, setBackImage] = useState<File | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      setLoading(true);
      setLoadError("");
      try {
        const client = getSupabaseClient();
        const [categoryResult, productResult] = await Promise.all([
          client
            .from("categories")
            .select("slug, name")
            .order("sort_order", { ascending: true }),
          client
            .from("products")
            .select(
              "slug, name, category_slug, colorway, description, is_active, front_image_path, back_image_path, product_variants(size, price_minor, stock_quantity)",
            )
            .order("created_at", { ascending: false }),
        ]);
        if (categoryResult.error) throw categoryResult.error;
        if (productResult.error) throw productResult.error;
        if (active) {
          const loadedCategories = categoryResult.data ?? [];
          setCategories(loadedCategories);
          setCategorySlug((current) => current || loadedCategories[0]?.slug || "");
          setProducts((productResult.data ?? []) as ProductRow[]);
        }
      } catch (error) {
        if (active) setLoadError(messageOf(error));
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!selectedSlug) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedSlug(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedSlug]);

  const resetForm = () => {
    formRef.current?.reset();
    setName("");
    setSlug("");
    setColorway("");
    setDescription("");
    setPrice("");
    setSizes(["S", "M", "L", "XL"]);
    setStock("");
    setFrontImage(null);
    setBackImage(null);
  };

  const toggleSize = (size: Size) => {
    setSizes((current) =>
      current.includes(size)
        ? current.filter((value) => value !== size)
        : [...current, size].sort((a, b) => SIZES.indexOf(a) - SIZES.indexOf(b)),
    );
  };

  const createProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError("");
    setSuccess("");

    const normalizedSlug = makeSlug(slug);
    const parsedPrice = Number(price);
    const priceMinor = Math.round(parsedPrice * 100);
    const stockQuantity = stock.trim() === "" ? null : Number(stock);

    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug)) {
      setSubmitError("Enter a product slug using lowercase letters, numbers, and hyphens.");
      return;
    }
    if (!Number.isFinite(parsedPrice) || priceMinor < 0 || !Number.isSafeInteger(priceMinor)) {
      setSubmitError("Enter a valid product price.");
      return;
    }
    if (sizes.length === 0) {
      setSubmitError("Select at least one size.");
      return;
    }
    if (
      stockQuantity !== null &&
      (!Number.isInteger(stockQuantity) || stockQuantity < 0)
    ) {
      setSubmitError("Stock must be a non-negative whole number, or left blank for untracked stock.");
      return;
    }
    if (!frontImage) {
      setSubmitError("Choose a front image for the product.");
      return;
    }

    setSaving(true);
    const uploadedPaths: string[] = [];
    try {
      const frontPath = await uploadProductImage(frontImage, normalizedSlug);
      uploadedPaths.push(frontPath);
      let backPath: string | null = null;
      if (backImage) {
        backPath = await uploadProductImage(backImage, normalizedSlug);
        uploadedPaths.push(backPath);
      }

      const variants = sizes.map((size) => ({
        size,
        price_minor: priceMinor,
        stock_quantity: stockQuantity,
      }));
      const { error } = await getSupabaseClient().rpc("admin_create_product", {
        p_slug: normalizedSlug,
        p_category_slug: categorySlug,
        p_name: name.trim(),
        p_colorway: colorway.trim(),
        p_description: description.trim(),
        p_front_image_path: frontPath,
        p_back_image_path: backPath,
        p_variants: variants,
      });
      if (error) throw error;

      setSuccess(`${name.trim()} was added to the customer catalog.`);
      resetForm();
      setRefreshKey((current) => current + 1);
    } catch (error) {
      const failure = messageOf(error);
      if (uploadedPaths.length > 0) {
        try {
          const { error: cleanupError } = await getSupabaseClient()
            .storage.from("product-images")
            .remove(uploadedPaths);
          setSubmitError(
            cleanupError
              ? `${failure} Image cleanup also failed: ${cleanupError.message}`
              : failure,
          );
        } catch (cleanupError) {
          setSubmitError(
            `${failure} Image cleanup also failed: ${messageOf(cleanupError)}`,
          );
        }
      } else {
        setSubmitError(failure);
      }
    } finally {
      setSaving(false);
    }
  };

  const normalizedSearch = search.trim().toLowerCase();
  const filteredProducts = products.filter((product) => {
    const matchesSearch = [
      product.name,
      product.slug,
      product.category_slug,
      product.colorway,
      product.description,
    ].some((value) => value.toLowerCase().includes(normalizedSearch));
    return (
      matchesSearch &&
      (!categoryFilter || product.category_slug === categoryFilter) &&
      (!activeFilter ||
        (activeFilter === "active" ? product.is_active : !product.is_active))
    );
  });
  const pageCount = Math.max(1, Math.ceil(filteredProducts.length / PRODUCTS_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleProducts = filteredProducts.slice(
    (currentPage - 1) * PRODUCTS_PAGE_SIZE,
    currentPage * PRODUCTS_PAGE_SIZE,
  );
  const selectedProduct = products.find((product) => product.slug === selectedSlug);
  const imageUrl = (path: string | null) =>
    path
      ? getSupabaseClient().storage.from("product-images").getPublicUrl(path).data.publicUrl
      : null;

  return (
    <section className="space-y-8">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-700">
          Catalog
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Products</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Add products and size variants to the live customer catalog.
        </p>
      </div>

      <form
        ref={formRef}
        onSubmit={createProduct}
        className="grid gap-5 border border-black/10 bg-white p-5 sm:grid-cols-2 sm:p-7"
      >
        <h2 className="text-lg font-semibold sm:col-span-2">Add a product</h2>
        <label className="grid gap-2 text-sm font-medium">
          Product name
          <input
            required
            maxLength={120}
            value={name}
            onChange={(event) => {
              const nextName = event.target.value;
              setName(nextName);
              if (!slug || slug === makeSlug(name)) setSlug(makeSlug(nextName));
            }}
            className="min-h-11 border border-neutral-300 px-3"
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Product slug
          <input
            required
            maxLength={100}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            className="min-h-11 border border-neutral-300 px-3"
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Category
          <select
            required
            value={categorySlug}
            onChange={(event) => setCategorySlug(event.target.value)}
            className="min-h-11 border border-neutral-300 bg-white px-3"
          >
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Colorway
          <input
            required
            maxLength={80}
            value={colorway}
            onChange={(event) => setColorway(event.target.value)}
            className="min-h-11 border border-neutral-300 px-3"
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Price (ZAR)
          <input
            type="number"
            required
            min="0"
            step="0.01"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            className="min-h-11 border border-neutral-300 px-3"
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Stock per size
          <input
            type="number"
            min="0"
            step="1"
            value={stock}
            onChange={(event) => setStock(event.target.value)}
            placeholder="Blank means untracked"
            className="min-h-11 border border-neutral-300 px-3"
          />
        </label>
        <fieldset className="grid gap-2 sm:col-span-2">
          <legend className="text-sm font-medium">Available sizes</legend>
          <div className="flex flex-wrap gap-2">
            {SIZES.map((size) => (
              <label
                key={size}
                className="flex items-center gap-2 border border-neutral-200 px-3 py-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={sizes.includes(size)}
                  onChange={() => toggleSize(size)}
                />
                {size}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="grid gap-2 text-sm font-medium">
          Front image (JPEG, PNG, or WebP; up to 5 MB)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            onChange={(event) => setFrontImage(event.target.files?.[0] ?? null)}
            className="block min-h-11 w-full border border-neutral-300 px-3 py-2"
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Back image (optional; same limits)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => setBackImage(event.target.files?.[0] ?? null)}
            className="block min-h-11 w-full border border-neutral-300 px-3 py-2"
          />
        </label>
        <label className="grid gap-2 text-sm font-medium sm:col-span-2">
          Description
          <textarea
            maxLength={1000}
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="border border-neutral-300 px-3 py-2"
          />
        </label>
        {submitError && (
          <p role="alert" className="text-sm text-red-700 sm:col-span-2">
            {submitError}
          </p>
        )}
        {success && (
          <p role="status" className="text-sm text-green-800 sm:col-span-2">
            {success}
          </p>
        )}
        <button
          type="submit"
          disabled={saving || categories.length === 0}
          className="min-h-12 bg-neutral-950 px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-2"
        >
          {saving ? "Saving product…" : "Add product"}
        </button>
      </form>

      <section>
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Catalog products</h2>
            <p className="mt-1 text-sm text-neutral-600">
              {products.length} product{products.length === 1 ? "" : "s"} in the database
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRefreshKey((current) => current + 1)}
            className="text-sm font-semibold underline underline-offset-4"
          >
            Refresh
          </button>
        </div>
        {loadError && (
          <p role="alert" className="mt-4 border border-red-200 bg-white p-4 text-sm text-red-800">
            {loadError}
          </p>
        )}
        {loading ? (
          <p className="mt-5 text-sm text-neutral-600" role="status">
            Loading products…
          </p>
        ) : products.length > 0 ? (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px_170px]">
              <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
                Search products
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Name, slug, category, or colorway"
                  className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
                />
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
                Category
                <select
                  value={categoryFilter}
                  onChange={(event) => {
                    setCategoryFilter(event.target.value);
                    setPage(1);
                  }}
                  className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
                >
                  <option value="">All categories</option>
                  {categories.map((category) => (
                    <option key={category.slug} value={category.slug}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-neutral-600">
                Product status
                <select
                  value={activeFilter}
                  onChange={(event) => {
                    setActiveFilter(event.target.value);
                    setPage(1);
                  }}
                  className="min-h-11 border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900"
                >
                  <option value="">All products</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
            </div>
            <p className="mt-4 text-sm text-neutral-600">
              Showing {filteredProducts.length === 0 ? 0 : (currentPage - 1) * PRODUCTS_PAGE_SIZE + 1}–
              {Math.min(currentPage * PRODUCTS_PAGE_SIZE, filteredProducts.length)} of{" "}
              {filteredProducts.length} filtered products ({products.length} total)
            </p>
            {filteredProducts.length > 0 ? (
              <>
                <ul className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {visibleProducts.map((product) => {
                  const frontImageUrl = imageUrl(product.front_image_path);
                  return (
                    <li key={product.slug}>
                      <button
                        type="button"
                        onClick={() => setSelectedSlug(product.slug)}
                        className="group flex h-full w-full flex-col overflow-hidden border border-black/10 bg-white text-left transition hover:border-neutral-500 hover:shadow-md focus-visible:outline"
                        aria-label={`View details for ${product.name}`}
                      >
                        <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                          {frontImageUrl ? (
                            <img
                              src={frontImageUrl}
                              alt=""
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                            />
                          ) : (
                            <div className="grid h-full place-items-center text-sm text-neutral-500">
                              No product image
                            </div>
                          )}
                        </div>
                        <div className="flex flex-1 items-start justify-between gap-3 p-4">
                          <div className="min-w-0">
                            <p className="font-semibold">{product.name}</p>
                            <p className="mt-1 truncate text-xs text-neutral-600">
                              {categories.find((category) => category.slug === product.category_slug)
                                ?.name ?? product.category_slug}{" "}
                              · {product.colorway}
                            </p>
                            <p
                              className={`mt-3 text-xs font-semibold ${
                                product.is_active ? "text-green-800" : "text-neutral-500"
                              }`}
                            >
                              {product.is_active ? "Active" : "Inactive"}
                            </p>
                          </div>
                          <p className="shrink-0 text-sm font-semibold">
                            {product.product_variants.length
                              ? formatPrice(product.product_variants[0].price_minor)
                              : "No variants"}
                          </p>
                        </div>
                      </button>
                    </li>
                  );
                })}
                </ul>
                {pageCount > 1 && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-neutral-600">
                    <p>
                      Page {currentPage} of {pageCount}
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
                )}
              </>
            ) : (
              <p className="mt-3 border border-black/10 bg-white p-5 text-sm text-neutral-600">
                No products match your search and filters.
              </p>
            )}
          </>
        ) : (
          !loadError && (
            <p className="mt-4 border border-black/10 bg-white p-5 text-sm text-neutral-600">
              {loading ? "Loading products…" : "No products found."}
            </p>
          )
        )}
      </section>

      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4 sm:p-8"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedSlug(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-dialog-title"
            className="my-auto w-full max-w-4xl bg-[#f3f1ed] shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-black/10 bg-white px-5 py-4">
              <h2 id="product-dialog-title" className="text-lg font-semibold">
                Product details
              </h2>
              <button
                type="button"
                onClick={() => setSelectedSlug(null)}
                aria-label="Close product details"
                className="grid size-10 place-items-center text-2xl leading-none text-neutral-600 hover:bg-neutral-100"
              >
                ×
              </button>
            </header>
            <div className="max-h-[calc(100vh-8rem)] overflow-y-auto p-5 sm:p-7">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="grid content-start gap-3">
                  {[
                    { path: selectedProduct.front_image_path, view: "front" },
                    { path: selectedProduct.back_image_path, view: "back" },
                  ].map(({ path, view }) => {
                    if (!path) return null;
                    const url = imageUrl(path);
                    return url ? (
                      <img
                        key={path}
                        src={url}
                        alt={`${selectedProduct.name} ${view} view`}
                        className="max-h-[440px] w-full bg-white object-contain"
                      />
                    ) : null;
                  })}
                  {!selectedProduct.front_image_path && !selectedProduct.back_image_path && (
                    <p className="grid aspect-[4/3] place-items-center bg-white text-sm text-neutral-500">
                      No product images
                    </p>
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.18em] text-red-700">
                        {categories.find((category) => category.slug === selectedProduct.category_slug)
                          ?.name ?? selectedProduct.category_slug}
                      </p>
                      <h3 className="mt-2 text-2xl font-semibold">{selectedProduct.name}</h3>
                    </div>
                    <span
                      className={`border px-2.5 py-1 text-xs font-semibold ${
                        selectedProduct.is_active
                          ? "border-green-200 bg-green-50 text-green-800"
                          : "border-neutral-200 bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {selectedProduct.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <dl className="mt-6 grid gap-3 border-y border-black/10 py-4 text-sm">
                    <div>
                      <dt className="text-xs text-neutral-500">Product slug</dt>
                      <dd className="mt-1 font-medium">{selectedProduct.slug}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-neutral-500">Colorway</dt>
                      <dd className="mt-1 font-medium">{selectedProduct.colorway}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-neutral-500">Description</dt>
                      <dd className="mt-1 whitespace-pre-wrap leading-6">
                        {selectedProduct.description || "No description provided."}
                      </dd>
                    </div>
                  </dl>
                  <section className="mt-5">
                    <h4 className="text-sm font-semibold">Available sizes and stock</h4>
                    {selectedProduct.product_variants.length > 0 ? (
                      <ul className="mt-2 divide-y divide-black/10 border-y border-black/10 bg-white text-sm">
                        {selectedProduct.product_variants
                          .slice()
                          .sort((first, second) => SIZES.indexOf(first.size) - SIZES.indexOf(second.size))
                          .map((variant) => (
                            <li
                              key={variant.size}
                              className="flex items-center justify-between gap-3 px-3 py-2.5"
                            >
                              <span className="font-medium">Size {variant.size}</span>
                              <span>{formatPrice(variant.price_minor)}</span>
                              <span className="text-neutral-600">
                                {variant.stock_quantity === null
                                  ? "Untracked stock"
                                  : `${variant.stock_quantity} in stock`}
                              </span>
                            </li>
                          ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-neutral-600">No size variants are available.</p>
                    )}
                  </section>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

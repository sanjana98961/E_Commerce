import React from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { SearchOff } from "@mui/icons-material";
import ProductItem from "../components/ProductItem";
import { productApi } from "../api";
import { useApi } from "../hooks/useApi";
import { useCategories } from "../hooks/useStoreData";
import { EmptyState, ErrorState, Pagination, ProductGridSkeleton } from "../components/ui";

const PAGE_SIZE = 12;

// Filters, sort and page live in the URL, so results can be shared, bookmarked and
// survive the back button. The category comes from /productlist/:category.
const ProductList = () => {
  const { category } = useParams();
  const [params, setParams] = useSearchParams();
  const { data: categories } = useCategories();

  const search = params.get("search") || "";
  const sort = params.get("sort") || "newest";
  const color = params.get("color") || "";
  const size = params.get("size") || "";
  const inStock = params.get("inStock") === "true";
  const minPrice = params.get("minPrice") || "";
  const maxPrice = params.get("maxPrice") || "";
  const page = Math.max(1, parseInt(params.get("page"), 10) || 1);

  const { data: filters } = useApi(() => productApi.filters(category), [category], { initialData: { colors: [], sizes: [] } });

  const { data, loading, error, reload } = useApi(
    () => productApi.list({
      category, search, sort, color, size, minPrice, maxPrice, page, limit: PAGE_SIZE,
      inStock: inStock ? "true" : undefined,
    }),
    [category, search, sort, color, size, minPrice, maxPrice, page, inStock],
    { initialData: { products: [], total: 0, totalPages: 1 } }
  );

  // Changing any filter goes back to page 1.
  const update = (changes, resetPage = true) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (resetPage) next.delete("page");
    setParams(next);
  };

  const categoryName = categories.find((c) => c.slug === category)?.name || category;
  const title = search ? `Results for "${search}"` : categoryName || "All products";
  const hasFilters = Boolean(color || size || inStock || minPrice || maxPrice || search);

  return (
    <div className="container-page py-8">
      <nav className="mb-2 text-sm text-gray-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-gray-800">Home</Link> /{" "}
        <Link to="/productlist" className="hover:text-gray-800">Shop</Link>
        {category && <> / <span className="text-gray-800">{categoryName}</span></>}
      </nav>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
        <h1 className={`text-2xl font-bold sm:text-3xl ${search ? "" : "capitalize"}`}>{title}</h1>
        {!loading && <p className="text-sm text-gray-500">{data.total} {data.total === 1 ? "product" : "products"}</p>}
      </div>

      {categories.length > 0 && (
        <div className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1">
          <Link to={`/productlist${search ? `?search=${encodeURIComponent(search)}` : ""}`}
            className={`badge whitespace-nowrap px-4 py-2 text-sm ${!category ? "bg-gray-900 text-white" : "bg-white text-gray-700 ring-1 ring-gray-300 hover:bg-gray-50"}`}>All</Link>
          {categories.map((c) => (
            <Link key={c._id} to={`/productlist/${c.slug}${search ? `?search=${encodeURIComponent(search)}` : ""}`}
              className={`badge whitespace-nowrap px-4 py-2 text-sm ${category === c.slug ? "bg-gray-900 text-white" : "bg-white text-gray-700 ring-1 ring-gray-300 hover:bg-gray-50"}`}>
              {c.name}
            </Link>
          ))}
        </div>
      )}

      <div className="card mb-6 grid grid-cols-2 gap-3 p-4 md:grid-cols-6">
        <select aria-label="Colour" name="color" value={color} onChange={(e) => update({ color: e.target.value })} className="input">
          <option value="">All colours</option>
          {filters.colors.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Size" name="size" value={size} onChange={(e) => update({ size: e.target.value })} className="input">
          <option value="">All sizes</option>
          {filters.sizes.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input aria-label="Minimum price" type="number" min="0" placeholder="Min price" defaultValue={minPrice} key={`min-${minPrice}`}
          onBlur={(e) => e.target.value !== minPrice && update({ minPrice: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && update({ minPrice: e.target.value })} className="input" />
        <input aria-label="Maximum price" type="number" min="0" placeholder="Max price" defaultValue={maxPrice} key={`max-${maxPrice}`}
          onBlur={(e) => e.target.value !== maxPrice && update({ maxPrice: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && update({ maxPrice: e.target.value })} className="input" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={inStock} onChange={(e) => update({ inStock: e.target.checked ? "true" : "" })} className="h-4 w-4 accent-teal-600" />
          In stock only
        </label>
        <select aria-label="Sort products" value={sort} onChange={(e) => update({ sort: e.target.value })} className="input">
          <option value="newest">Newest</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
          <option value="name">Name</option>
        </select>
        {hasFilters && (
          <button type="button" className="link col-span-2 justify-self-start text-sm md:col-span-6"
            onClick={() => setParams(new URLSearchParams(sort !== "newest" ? { sort } : {}))}>
            Clear filters
          </button>
        )}
      </div>

      {loading ? (
        <ProductGridSkeleton count={8} />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data.products.length === 0 ? (
        <EmptyState
          icon={<SearchOff />}
          title="No products found"
          message={hasFilters ? "Try removing some filters or searching for something else." : "There are no products here yet."}
          action={<Link to="/productlist" className="btn-primary">Browse all products</Link>}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {data.products.map((item) => <ProductItem item={item} key={item._id} />)}
          </div>
          <Pagination page={data.page || page} totalPages={data.totalPages}
            onChange={(p) => { update({ page: p > 1 ? String(p) : "" }, false); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
        </>
      )}
    </div>
  );
};

export default ProductList;

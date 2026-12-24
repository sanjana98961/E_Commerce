import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { FavoriteBorderOutlined } from "@mui/icons-material";
import { fetchWishlist, moveWishlistToCart, toggleWishlist } from "../Redux/wishlistRedux";
import { needsOptions } from "../components/ProductItem";
import { formatPrice, imgFallback } from "../utils/format";
import { toast } from "../components/Toast";
import { EmptyState, ProductGridSkeleton, Spinner, StockBadge } from "../components/ui";

const Wishlist = () => {
  const dispatch = useDispatch();
  const { items, loading, loaded } = useSelector((state) => state.wishlist);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => { dispatch(fetchWishlist()); }, [dispatch]);

  const moveToCart = async (product) => {
    setBusyId(product._id);
    const result = await dispatch(moveWishlistToCart({ productId: product._id }));
    setBusyId(null);
    if (moveWishlistToCart.fulfilled.match(result)) toast.success(`${product.title} moved to your cart`);
    else toast.error(result.payload);
  };

  const remove = async (product) => {
    setBusyId(product._id);
    const result = await dispatch(toggleWishlist(product._id));
    setBusyId(null);
    if (toggleWishlist.fulfilled.match(result)) toast.success("Removed from wishlist");
    else toast.error(result.payload);
  };

  return (
    <div className="container-page py-10">
      <h1 className="mb-6 text-2xl font-bold sm:text-3xl">Wishlist</h1>
      {loading && !loaded ? (
        <ProductGridSkeleton count={4} />
      ) : items.length === 0 ? (
        <EmptyState icon={<FavoriteBorderOutlined />} title="Your wishlist is empty"
          message="Tap the heart on any product to save it for later."
          action={<Link to="/productlist" className="btn-primary">Browse products</Link>} />
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {items.map((p) => (
            <div key={p._id} className="card flex flex-col overflow-hidden">
              <Link to={`/product/${p._id}`} className="block aspect-square bg-gray-100">
                <img src={p.img} alt={p.title} onError={imgFallback} className="h-full w-full object-cover" loading="lazy" />
              </Link>
              <div className="flex flex-1 flex-col gap-2 p-3 sm:p-4">
                <Link to={`/product/${p._id}`} className="line-clamp-2 text-sm font-medium hover:text-teal-700 sm:text-base">{p.title}</Link>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{formatPrice(p.price)}</span>
                  <StockBadge stock={p.stock} />
                </div>
                <div className="mt-auto flex flex-col gap-2 pt-2">
                  {p.stock <= 0 ? (
                    <button type="button" className="btn-outline btn-sm py-2" disabled>Out of stock</button>
                  ) : needsOptions(p) ? (
                    <Link to={`/product/${p._id}`} className="btn-dark btn-sm py-2">Choose options</Link>
                  ) : (
                    <button type="button" onClick={() => moveToCart(p)} disabled={busyId === p._id} className="btn-dark btn-sm py-2">
                      {busyId === p._id && <Spinner className="h-4 w-4" />} Move to cart
                    </button>
                  )}
                  <button type="button" onClick={() => remove(p)} disabled={busyId === p._id} className="btn-ghost btn-sm text-red-600">Remove</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Wishlist;

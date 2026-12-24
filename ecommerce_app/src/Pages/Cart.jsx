import React from "react";
import { DeleteOutline, ShoppingBagOutlined, WarningAmber } from "@mui/icons-material";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom"
import { removeFromCart, updateCartQuantity } from "../Redux/Cartredux";
import { formatPrice, imgFallback } from "../utils/format";
import { useCheckoutConfig } from "../hooks/useStoreData";
import { toast } from "../components/Toast";
import { EmptyState, QuantitySelector } from "../components/ui";

const CartLine = ({ item, busy }) => {
  const dispatch = useDispatch();
  const p = item.product;

  const change = async (quantity) => {
    const result = await dispatch(updateCartQuantity({ itemId: item._id, quantity }));
    if (updateCartQuantity.rejected.match(result)) toast.error(result.payload);
  };
  const remove = async () => {
    const result = await dispatch(removeFromCart(item._id));
    if (removeFromCart.fulfilled.match(result)) toast.success(`${p.title} removed from cart`);
    else toast.error(result.payload);
  };

  return (
    <li className="flex gap-4 py-5">
      <Link to={`/product/${p._id}`} className="shrink-0">
        <img src={p.img} alt={p.title} onError={imgFallback} className="h-24 w-24 rounded-lg object-cover sm:h-28 sm:w-28" />
      </Link>
      <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <Link to={`/product/${p._id}`} className="font-medium hover:text-teal-700">{p.title}</Link>
          <p className="text-sm text-gray-500">
            {[item.size && `Size: ${item.size}`, item.color && `Colour: ${item.color}`].filter(Boolean).join(" · ")}
          </p>
          <p className="text-sm text-gray-700">{formatPrice(p.price)} each</p>
          {p.stock <= 0 ? (
            <p className="flex items-center gap-1 text-sm text-red-600"><WarningAmber fontSize="small" /> Out of stock: remove it to check out</p>
          ) : item.exceedsStock ? (
            <p className="flex items-center gap-1 text-sm text-red-600"><WarningAmber fontSize="small" /> Only {p.stock} in stock: lower the quantity</p>
          ) : null}
        </div>
        <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
          <QuantitySelector value={item.quantity} onChange={change} min={1} max={Math.max(item.quantity, p.stock)} disabled={busy} />
          <p className="font-semibold">{formatPrice(item.lineTotal ?? p.price * item.quantity)}</p>
          <button type="button" onClick={remove} disabled={busy} className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-red-600">
            <DeleteOutline fontSize="small" /> Remove
          </button>
        </div>
      </div>
    </li>
  );
};

const Cart = () => {
  const cart = useSelector((state) => state.cart);
  const user = useSelector((state) => state.user.currentUser);
  const { data: checkout } = useCheckoutConfig();
  const navigate = useNavigate();

  if (!cart.items.length) {
    return (
      <div className="container-page py-10">
        <h1 className="mb-6 text-2xl font-bold sm:text-3xl">Your cart</h1>
        <EmptyState icon={<ShoppingBagOutlined />} title="Your cart is empty" message="Looks like you haven't added anything yet."
          action={<Link to="/productlist" className="btn-primary">Start shopping</Link>} />
      </div>
    );
  }

  // Guests see an estimate; the server's figure is shown once logged in.
  const shipping = user
    ? cart.shippingFee
    : cart.subtotal >= checkout.freeShippingThreshold && checkout.freeShippingThreshold > 0 ? 0 : checkout.shippingFee;
  const total = cart.subtotal + shipping;
  const remainingForFree = checkout.freeShippingThreshold - cart.subtotal;

  const goToCheckout = () => {
    if (cart.hasStockIssues) return toast.error("Some items exceed available stock. Please update your cart first.");
    navigate("/checkout");
  };

  return (
    <div className="container-page py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold sm:text-3xl">Your cart <span className="text-lg font-normal text-gray-500">({cart.count} {cart.count === 1 ? "item" : "items"})</span></h1>
        <Link to="/productlist" className="link text-sm">Continue shopping</Link>
      </div>

      <div className="grid gap-8 lg:grid-cols-3">
        <ul className="card divide-y divide-gray-100 px-4 sm:px-6 lg:col-span-2">
          {cart.items.map((item) => <CartLine key={item._id} item={item} busy={cart.loading} />)}
        </ul>

        <aside className="card h-fit space-y-4 p-6 lg:sticky lg:top-24">
          <h2 className="text-lg font-semibold">Order summary</h2>
          <div className="flex justify-between text-sm"><span>Subtotal</span><span>{formatPrice(cart.subtotal)}</span></div>
          <div className="flex justify-between text-sm">
            <span>Shipping</span>
            <span>{shipping === 0 ? <span className="font-medium text-green-700">Free</span> : formatPrice(shipping)}</span>
          </div>
          {shipping > 0 && remainingForFree > 0 && (
            <p className="rounded-lg bg-teal-50 p-3 text-xs text-teal-800">Add {formatPrice(remainingForFree)} more for free shipping.</p>
          )}
          <div className="flex justify-between border-t border-gray-200 pt-4 text-base font-semibold"><span>Total</span><span>{formatPrice(total)}</span></div>
          <button type="button" onClick={goToCheckout} disabled={cart.loading} className="btn-dark w-full py-3">
            {user ? "Proceed to checkout" : "Log in to check out"}
          </button>
          {!user && <p className="text-center text-xs text-gray-500">Your cart will be kept when you log in.</p>}
        </aside>
      </div>
    </div>
  );
};

export default Cart;

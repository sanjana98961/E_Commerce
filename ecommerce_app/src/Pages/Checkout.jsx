import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { CreditCard, LocalAtmOutlined, ShoppingBagOutlined } from "@mui/icons-material";
import { orderApi, userApi } from "../api";
import { useApi } from "../hooks/useApi";
import { useCheckoutConfig } from "../hooks/useStoreData";
import { fetchCart } from "../Redux/Cartredux";
import { getErrorMessage, getFieldErrors } from "../requestMethod";
import AddressForm, { AddressText } from "../components/AddressForm";
import { toast } from "../components/Toast";
import { EmptyState, LineSkeleton, PageLoader, Spinner } from "../components/ui";
import { formatPrice, imgFallback } from "../utils/format";
import { normalizeFieldErrors } from "../utils/validation";

const Checkout = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const cart = useSelector((state) => state.cart);
  const { data: config, loading: configLoading } = useCheckoutConfig();
  const { data: addresses, loading: addressesLoading, setData: setAddresses } = useApi(userApi.addresses, [], { initialData: [] });

  const [addressId, setAddressId] = useState(null);
  const [showNewAddress, setShowNewAddress] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [placing, setPlacing] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressErrors, setAddressErrors] = useState({});
  const [cartChecked, setCartChecked] = useState(false);

  // Always check out against the server's current cart, prices and stock.
  useEffect(() => { dispatch(fetchCart()).finally(() => setCartChecked(true)); }, [dispatch]);

  useEffect(() => {
    if (addressesLoading) return;
    if (!addresses.length) setShowNewAddress(true);
    else if (!addressId || !addresses.some((a) => a._id === addressId)) {
      setAddressId((addresses.find((a) => a.isDefault) || addresses[0])._id);
    }
  }, [addresses, addressesLoading, addressId]);

  const saveAddress = async (address) => {
    setSavingAddress(true);
    setAddressErrors({});
    try {
      const list = await userApi.addAddress({ ...address, isDefault: addresses.length === 0 });
      setAddresses(list);
      setAddressId(list[list.length - 1]._id);
      setShowNewAddress(false);
      toast.success("Address saved");
    } catch (err) {
      setAddressErrors(normalizeFieldErrors(getFieldErrors(err)));
      toast.error(getErrorMessage(err));
    } finally {
      setSavingAddress(false);
    }
  };

  const placeOrder = async () => {
    if (!addressId) return toast.error("Please add a shipping address");
    setPlacing(true);
    try {
      const { order, checkoutUrl } = await orderApi.create({ addressId, paymentMethod });
      dispatch(fetchCart());
      if (checkoutUrl) {
        // Off to Stripe's secure page; it returns to /order-confirmation/:id.
        window.location.assign(checkoutUrl);
        return;
      }
      navigate(`/order-confirmation/${order._id}`, { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
      dispatch(fetchCart()); // stock or prices may have changed
      setPlacing(false);
    }
  };

  if (!cartChecked && !cart.items.length) return <PageLoader label="Loading your cart..." />;

  if (!cart.items.length) {
    return (
      <div className="container-page py-10">
        <EmptyState icon={<ShoppingBagOutlined />} title="Your cart is empty" message="Add something to your cart to check out."
          action={<Link to="/productlist" className="btn-primary">Start shopping</Link>} />
      </div>
    );
  }

  const paymentOption = (value, Icon, title, description, disabled) => (
    <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${paymentMethod === value ? "border-teal-600 bg-teal-50" : "border-gray-200"} ${disabled ? "cursor-not-allowed opacity-50" : ""}`}>
      <input type="radio" name="payment" value={value} checked={paymentMethod === value} disabled={disabled}
        onChange={() => setPaymentMethod(value)} className="mt-1 accent-teal-600" />
      <Icon className="text-gray-600" />
      <span>
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-gray-500">{description}</span>
      </span>
    </label>
  );

  return (
    <div className="container-page py-10">
      <h1 className="mb-8 text-2xl font-bold sm:text-3xl">Checkout</h1>
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">1. Shipping address</h2>
              {addresses.length > 0 && !showNewAddress && (
                <button type="button" className="link text-sm" onClick={() => setShowNewAddress(true)}>+ Add new address</button>
              )}
            </div>
            {addressesLoading ? <LineSkeleton rows={2} /> : (
              <>
                {!showNewAddress && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {addresses.map((a) => (
                      <label key={a._id} className={`flex cursor-pointer gap-3 rounded-lg border p-4 ${addressId === a._id ? "border-teal-600 bg-teal-50" : "border-gray-200 hover:border-gray-300"}`}>
                        <input type="radio" name="address" checked={addressId === a._id} onChange={() => setAddressId(a._id)} className="mt-1 accent-teal-600" />
                        <AddressText address={a} />
                      </label>
                    ))}
                  </div>
                )}
                {showNewAddress && (
                  <AddressForm onSubmit={saveAddress} busy={savingAddress} serverErrors={addressErrors}
                    submitLabel="Save and use this address"
                    onCancel={addresses.length ? () => setShowNewAddress(false) : undefined} />
                )}
              </>
            )}
          </section>

          <section className="card p-6">
            <h2 className="mb-4 text-lg font-semibold">2. Payment method</h2>
            {configLoading ? <LineSkeleton rows={2} /> : (
              <div className="space-y-3">
                {paymentOption("cod", LocalAtmOutlined, "Cash on Delivery", "Pay in cash when your order arrives.")}
                {paymentOption("card", CreditCard, "Credit / debit card",
                  config.cardEnabled ? "Pay securely with Stripe. You'll be redirected to complete payment." : "Card payments aren't available at the moment.",
                  !config.cardEnabled)}
              </div>
            )}
          </section>
        </div>

        <aside className="card h-fit space-y-4 p-6 lg:sticky lg:top-24">
          <h2 className="text-lg font-semibold">3. Review your order</h2>
          <ul className="max-h-72 space-y-3 overflow-y-auto">
            {cart.items.map((item) => (
              <li key={item._id} className="flex gap-3">
                <img src={item.product.img} alt="" onError={imgFallback} className="h-14 w-14 rounded object-cover" />
                <div className="flex-1 text-sm">
                  <p className="line-clamp-1 font-medium">{item.product.title}</p>
                  <p className="text-gray-500">
                    Qty {item.quantity}{item.size && ` · ${item.size}`}{item.color && ` · ${item.color}`}
                  </p>
                  {item.exceedsStock && <p className="text-xs text-red-600">Only {item.product.stock} in stock</p>}
                </div>
                <span className="text-sm font-medium">{formatPrice(item.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-2 border-t border-gray-200 pt-4 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span>{formatPrice(cart.subtotal)}</span></div>
            <div className="flex justify-between"><span>Shipping</span><span>{cart.shippingFee === 0 ? <span className="text-green-700">Free</span> : formatPrice(cart.shippingFee)}</span></div>
            <div className="flex justify-between border-t border-gray-200 pt-3 text-base font-semibold"><span>Total</span><span>{formatPrice(cart.total)}</span></div>
          </div>
          {cart.hasStockIssues && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              Some items exceed available stock. <Link to="/cart" className="font-medium underline">Update your cart</Link>.
            </p>
          )}
          <button type="button" onClick={placeOrder} className="btn-dark w-full py-3 text-base"
            disabled={placing || cart.loading || cart.hasStockIssues || !addressId || showNewAddress}>
            {placing && <Spinner className="h-5 w-5" />}
            {placing ? "Placing order..." : paymentMethod === "card" ? `Pay ${formatPrice(cart.total)}` : "Place order"}
          </button>
          {showNewAddress && <p className="text-center text-xs text-gray-500">Save your address to continue.</p>}
        </aside>
      </div>
    </div>
  );
};

export default Checkout;

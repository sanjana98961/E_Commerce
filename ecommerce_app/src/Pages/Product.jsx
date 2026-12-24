import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from "react-router-dom";
import { useDispatch, useSelector } from 'react-redux';
import { Favorite, FavoriteBorderOutlined, ShoppingCartOutlined, LocalShippingOutlined } from '@mui/icons-material';
import { productApi } from "../api"
import { useApi } from '../hooks/useApi';
import { useCategories, useCheckoutConfig } from '../hooks/useStoreData';
import { addToCart } from '../Redux/Cartredux';
import { toggleWishlist } from '../Redux/wishlistRedux';
import { formatPrice, imgFallback } from '../utils/format';
import { toast } from '../components/Toast';
import { EmptyState, ErrorState, QuantitySelector, Spinner, StockBadge } from '../components/ui';

const OptionPicker = ({ label, options, value, onChange, error }) => (
  <fieldset>
    <legend className="mb-2 text-sm font-medium text-gray-700">{label}{value && <span className="ml-1 text-gray-900">: {value}</span>}</legend>
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => (
        <button key={opt} type="button" onClick={() => onChange(opt)} aria-pressed={value === opt}
          className={`min-w-[3rem] rounded-lg border px-3 py-2 text-sm font-medium capitalize transition-colors ${value === opt ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white hover:border-gray-500'}`}>
          {opt}
        </button>
      ))}
    </div>
    {error && <p className="field-error">{error}</p>}
  </fieldset>
)

const Product = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const dispatch = useDispatch()
  const user = useSelector((state) => state.user.currentUser)
  const inCart = useSelector((state) => state.cart.items.filter((i) => i.product._id === id).reduce((s, i) => s + i.quantity, 0))
  const inWishlist = useSelector((state) => state.wishlist.items.some((p) => p._id === id))
  const { data: categories } = useCategories()
  const { data: checkout } = useCheckoutConfig()

  const { data: product, loading, error, reload } = useApi(() => productApi.get(id), [id])
  const [quantity, setQuantity] = useState(1);
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [optionErrors, setOptionErrors] = useState({});
  const [adding, setAdding] = useState(false);

  // Preselect when there is only one option; reset when switching products.
  useEffect(() => {
    setQuantity(1)
    setOptionErrors({})
    setSize(product?.size?.length === 1 ? product.size[0] : "")
    setColor(product?.color?.length === 1 ? product.color[0] : "")
  }, [product])

  if (loading) {
    return (
      <div className="container-page grid gap-10 py-10 md:grid-cols-2">
        <div className="skeleton aspect-square w-full" />
        <div className="space-y-4">
          <div className="skeleton h-8 w-3/4" /><div className="skeleton h-6 w-1/4" /><div className="skeleton h-24 w-full" /><div className="skeleton h-12 w-1/2" />
        </div>
      </div>
    )
  }
  if (error) {
    return (
      <div className="container-page py-10">
        {error.toLowerCase().includes('not found') || error.toLowerCase().includes('invalid')
          ? <EmptyState title="Product not found" message="It may have been removed." action={<Link to="/productlist" className="btn-primary">Browse products</Link>} />
          : <ErrorState message={error} onRetry={reload} />}
      </div>
    )
  }

  const available = Math.max(0, product.stock - inCart)
  const outOfStock = product.stock <= 0

  const handleCartClick = async () => {
    const errors = {}
    if (product.size?.length > 1 && !size) errors.size = 'Please select a size'
    if (product.color?.length > 1 && !color) errors.color = 'Please select a colour'
    setOptionErrors(errors)
    if (Object.keys(errors).length) return

    setAdding(true)
    const result = await dispatch(addToCart({ product, quantity, size, color }))
    setAdding(false)
    if (addToCart.fulfilled.match(result)) {
      toast.success(`${quantity} × ${product.title} added to cart`)
      setQuantity(1)
    } else {
      toast.error(result.payload)
    }
  }

  const handleWishlist = async () => {
    if (!user) {
      toast.info('Please log in to save items to your wishlist')
      return navigate('/signin', { state: { from: { pathname: `/product/${id}` } } })
    }
    const result = await dispatch(toggleWishlist(product._id))
    if (toggleWishlist.fulfilled.match(result)) toast.success(result.payload.added ? 'Added to wishlist' : 'Removed from wishlist')
    else toast.error(result.payload)
  }

  const productCategories = categories.filter((c) => product.categories?.includes(c.slug))

  return (
    <div className="container-page py-8">
      <nav className="mb-6 text-sm text-gray-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-gray-800">Home</Link> /{" "}
        {productCategories[0]
          ? <Link to={`/productlist/${productCategories[0].slug}`} className="hover:text-gray-800">{productCategories[0].name}</Link>
          : <Link to="/productlist" className="hover:text-gray-800">Shop</Link>}
        {" "}/ <span className="text-gray-800">{product.title}</span>
      </nav>

      <div className="grid gap-8 md:grid-cols-2 lg:gap-14">
        <div className="overflow-hidden rounded-xl bg-white">
          <img className="aspect-square w-full object-cover" src={product.img} alt={product.title} onError={imgFallback} />
        </div>

        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">{product.title}</h1>
            <div className="mt-3 flex items-center gap-3">
              <span className="text-2xl font-semibold">{formatPrice(product.price)}</span>
              <StockBadge stock={product.stock} />
            </div>
          </div>

          <p className="whitespace-pre-line leading-relaxed text-gray-700">{product.desc}</p>

          {product.color?.length > 0 && (
            <OptionPicker label="Colour" options={product.color} value={color} error={optionErrors.color}
              onChange={(c) => { setColor(c); setOptionErrors((e) => ({ ...e, color: undefined })) }} />
          )}
          {product.size?.length > 0 && (
            <OptionPicker label="Size" options={product.size} value={size} error={optionErrors.size}
              onChange={(s) => { setSize(s); setOptionErrors((e) => ({ ...e, size: undefined })) }} />
          )}

          {!outOfStock && (
            <div>
              <p className="mb-2 text-sm font-medium text-gray-700">Quantity</p>
              <div className="flex items-center gap-3">
                <QuantitySelector value={quantity} onChange={setQuantity} min={1} max={Math.max(1, available)} disabled={available === 0} />
                {inCart > 0 && <span className="text-sm text-gray-500">{inCart} already in your cart</span>}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={handleCartClick} disabled={outOfStock || available === 0 || adding} className="btn-primary flex-1 py-3 text-base">
              {adding ? <Spinner className="h-5 w-5" /> : <ShoppingCartOutlined />}
              {outOfStock ? 'Out of stock' : available === 0 ? 'All available stock is in your cart' : 'Add to cart'}
            </button>
            <button type="button" onClick={handleWishlist} className="btn-outline py-3 text-base">
              {inWishlist ? <Favorite className="text-red-500" /> : <FavoriteBorderOutlined />}
              {inWishlist ? 'In wishlist' : 'Add to wishlist'}
            </button>
          </div>
          {inCart > 0 && <Link to="/cart" className="link inline-block text-sm">Go to cart →</Link>}

          <div className="flex items-start gap-3 rounded-lg bg-gray-100 p-4 text-sm text-gray-700">
            <LocalShippingOutlined className="text-teal-700" />
            <p>
              {checkout.shippingFee === 0
                ? 'Free shipping on this order.'
                : checkout.freeShippingThreshold > 0
                  ? `Free shipping on orders over ${formatPrice(checkout.freeShippingThreshold)}; otherwise ${formatPrice(checkout.shippingFee)}.`
                  : `Shipping: ${formatPrice(checkout.shippingFee)}.`}
              {' '}You can cancel any order before it ships.
            </p>
          </div>

          {productCategories.length > 0 && (
            <p className="text-sm text-gray-500">
              Category:{' '}
              {productCategories.map((c, i) => (
                <React.Fragment key={c._id}>{i > 0 && ', '}<Link to={`/productlist/${c.slug}`} className="link">{c.name}</Link></React.Fragment>
              ))}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default Product;

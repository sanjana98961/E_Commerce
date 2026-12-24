import { Add, DeleteOutline, Favorite, FavoriteBorderOutlined, Remove, ShoppingCartOutlined } from '@mui/icons-material'
import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux';
import { addToCart, removeFromCart, updateCartQuantity } from '../Redux/Cartredux';
import { toggleWishlist } from '../Redux/wishlistRedux';
import { formatPrice, imgFallback } from '../utils/format';
import { toast } from './Toast';
import { Spinner } from './ui';

// Products with several sizes/colours need a choice before they can go in the cart.
export const needsOptions = (p) => (p.size?.length || 0) > 1 || (p.color?.length || 0) > 1;

const list = (values) => (values || []).filter(Boolean);
const label = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Small selectable chips for sizes / colours, shown on the card only when there is a real choice.
const OptionChips = ({ name, options, value, onChange, swatch }) => (
  <div className='mt-2 flex flex-wrap items-center gap-1' role='radiogroup' aria-label={`Choose ${name}`}>
    {options.map((o) => (
      <button key={o} type='button' role='radio' aria-checked={value === o} onClick={() => onChange(value === o ? '' : o)}
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors ${value === o
          ? 'border-teal-600 bg-teal-50 text-teal-800'
          : 'border-gray-300 text-gray-700 hover:border-gray-500'}`}>
        {swatch && <span className='h-3 w-3 rounded-full border border-gray-300' style={{ backgroundColor: o }} aria-hidden='true' />}
        {swatch ? label(o) : o}
      </button>
    ))}
  </div>
)

const ProductItem = ({ item }) => {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const user = useSelector((state) => state.user.currentUser)
  const inWishlist = useSelector((state) => state.wishlist.items.some((p) => p._id === item._id))
  const cartItems = useSelector((state) => state.cart.items)
  const [busy, setBusy] = useState(false)

  const sizes = list(item.size)
  const colors = list(item.color)
  const [size, setSize] = useState(sizes.length === 1 ? sizes[0] : '')
  const [color, setColor] = useState(colors.length === 1 ? colors[0] : '')

  const outOfStock = item.stock <= 0
  const missing = sizes.length > 1 && !size ? 'size' : colors.length > 1 && !color ? 'colour' : null

  // The cart line for this product with the options picked on the card (if any).
  const productLines = cartItems.filter((l) => l.product?._id === item._id)
  const line = missing ? null : productLines.find((l) => (l.size || '') === size && (l.color || '') === color)
  const inCartTotal = productLines.reduce((s, l) => s + l.quantity, 0)
  const maxForLine = item.stock - (inCartTotal - (line?.quantity || 0))

  const run = async (action, successMsg) => {
    setBusy(true)
    const result = await dispatch(action)
    setBusy(false)
    if (result.meta.requestStatus === 'fulfilled') { if (successMsg) toast.success(successMsg) }
    else toast.error(result.payload)
  }

  const handleAdd = () => {
    if (missing) return toast.info(`Please choose a ${missing} first`)
    run(addToCart({ product: item, quantity: 1, size, color }), `${item.title} added to cart`)
  }
  const handleIncrease = () => {
    if (line.quantity >= maxForLine) return toast.info(`Only ${item.stock} of ${item.title} in stock`)
    run(updateCartQuantity({ itemId: line._id, quantity: line.quantity + 1 }))
  }
  const handleDecrease = () => {
    if (line.quantity <= 1) return run(removeFromCart(line._id), `${item.title} removed from cart`)
    run(updateCartQuantity({ itemId: line._id, quantity: line.quantity - 1 }))
  }

  const handleWishlist = async () => {
    if (!user) {
      toast.info('Please log in to save items to your wishlist')
      return navigate('/signin', { state: { from: { pathname: `/product/${item._id}` } } })
    }
    const result = await dispatch(toggleWishlist(item._id))
    if (toggleWishlist.fulfilled.match(result)) toast.success(result.payload.added ? 'Added to wishlist' : 'Removed from wishlist')
    else toast.error(result.payload)
  }

  const categories = list(item.categories)

  return (
    <div id='Container' className='card group relative flex flex-col overflow-hidden'>
      <Link to={`/product/${item._id}`} className='relative block aspect-square overflow-hidden bg-gray-100'>
        <img id='Image' className='h-full w-full object-cover transition-transform duration-500 group-hover:scale-105' src={item.img} alt={item.title} onError={imgFallback} loading='lazy' />
        {outOfStock && <span className='badge absolute left-2 top-2 z-10 bg-gray-900 text-white'>Out of stock</span>}
        {!outOfStock && item.stock <= 5 && <span className='badge absolute left-2 top-2 z-10 bg-amber-500 text-white'>Only {item.stock} left</span>}

        {/* Quick details: shown on hover (or keyboard focus) on devices that can hover. */}
        <div className='pointer-events-none absolute inset-x-0 bottom-0 translate-y-full bg-gray-900/85 p-3 text-white opacity-0 backdrop-blur-sm transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100'>
          {item.desc && <p className='line-clamp-3 text-xs leading-relaxed text-gray-100'>{item.desc}</p>}
          <dl className='mt-2 space-y-0.5 text-xs'>
            {categories.length > 0 && <div className='flex gap-1'><dt className='text-gray-400'>Category:</dt><dd className='truncate'>{categories.map(label).join(', ')}</dd></div>}
            {sizes.length > 0 && <div className='flex gap-1'><dt className='text-gray-400'>Size:</dt><dd>{sizes.join(', ')}</dd></div>}
            {colors.length > 0 && <div className='flex gap-1'><dt className='text-gray-400'>Colour:</dt><dd>{colors.map(label).join(', ')}</dd></div>}
            <div className='flex gap-1'><dt className='text-gray-400'>Stock:</dt><dd>{outOfStock ? 'Out of stock' : `${item.stock} available`}</dd></div>
          </dl>
          <span className='mt-2 inline-block text-xs font-semibold text-teal-300'>View full details →</span>
        </div>
      </Link>

      <button type='button' onClick={handleWishlist} id='FavIcon'
        aria-label={inWishlist ? `Remove ${item.title} from wishlist` : `Add ${item.title} to wishlist`}
        className='absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow hover:bg-white'>
        {inWishlist ? <Favorite className='text-red-500' fontSize='small' /> : <FavoriteBorderOutlined fontSize='small' />}
      </button>

      <div className='flex flex-1 flex-col p-3 sm:p-4'>
        <Link to={`/product/${item._id}`} className='line-clamp-2 text-sm font-medium text-gray-900 hover:text-teal-700 sm:text-base'>{item.title}</Link>
        <p className='mt-1 font-semibold'>{formatPrice(item.price)}</p>

        {!outOfStock && sizes.length > 1 && <OptionChips name='size' options={sizes} value={size} onChange={setSize} />}
        {!outOfStock && colors.length > 1 && <OptionChips name='colour' options={colors} value={color} onChange={setColor} swatch />}

        <div className='mt-auto pt-3'>
          {line ? (
            <div className='flex items-center justify-between rounded-lg bg-gray-900 text-white' aria-label={`${item.title} in cart`}>
              <button type='button' onClick={handleDecrease} disabled={busy}
                aria-label={line.quantity <= 1 ? `Remove ${item.title} from cart` : 'Decrease quantity'}
                className='flex h-9 w-10 items-center justify-center rounded-l-lg hover:bg-gray-700 disabled:opacity-50'>
                {line.quantity <= 1 ? <DeleteOutline fontSize='small' /> : <Remove fontSize='small' />}
              </button>
              <span className='flex items-center gap-1 text-sm font-semibold' aria-live='polite'>
                {busy ? <Spinner className='h-4 w-4' /> : line.quantity}
                <span className='font-normal text-gray-300'>in cart</span>
              </span>
              <button type='button' onClick={handleIncrease} disabled={busy || line.quantity >= maxForLine}
                aria-label='Increase quantity'
                className='flex h-9 w-10 items-center justify-center rounded-r-lg hover:bg-gray-700 disabled:opacity-40'>
                <Add fontSize='small' />
              </button>
            </div>
          ) : (
            <button type='button' onClick={handleAdd} disabled={outOfStock || busy || maxForLine <= 0} id='CartIcon'
              className={`w-full ${outOfStock ? 'btn-outline' : 'btn-dark'} btn-sm py-2`}>
              {busy ? <Spinner className='h-4 w-4' /> : <ShoppingCartOutlined fontSize='small' />}
              {outOfStock ? 'Out of stock' : maxForLine <= 0 ? 'Max in cart' : missing ? `Select ${missing}` : 'Add to cart'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export default ProductItem

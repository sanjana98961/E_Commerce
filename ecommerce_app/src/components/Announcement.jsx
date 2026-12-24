import React from 'react'
import { useCheckoutConfig } from '../hooks/useStoreData'
import { formatPrice } from '../utils/format'

// Shows the store's real shipping offer, as configured on the server.
const Announcement = () => {
  const { data, loading } = useCheckoutConfig()
  let text = 'Secure checkout · Easy cancellations before shipping'
  if (!loading && data.shippingFee === 0) text = 'Free shipping on every order'
  else if (!loading && data.freeShippingThreshold > 0) text = `Free shipping on orders over ${formatPrice(data.freeShippingThreshold)}`

  return (
    <div className='flex h-9 items-center justify-center bg-teal-800 px-4 text-center text-xs font-semibold text-white sm:text-sm' id='Container'>
      {text}
    </div>
  )
}

export default Announcement

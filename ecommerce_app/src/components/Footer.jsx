import { MailOutline, Phone } from '@mui/icons-material'
import React from 'react'
import { Link } from 'react-router-dom'
import { STORE_NAME, SUPPORT_EMAIL, SUPPORT_PHONE } from '../config'
import { useCategories } from '../hooks/useStoreData'

const Footer = () => {
  const { data: categories } = useCategories()
  const linkCls = 'text-sm text-gray-600 hover:text-teal-700'

  return (
    <footer className='mt-16 border-t border-gray-200 bg-white' id='Container'>
      <div className='container-page grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4'>
        <div id='Left'>
          <span id='Logo' className='text-xl font-bold'>{STORE_NAME}</span>
          <p id='Desc' className='mt-3 text-sm text-gray-600'>
            Everyday fashion and accessories, delivered to your door. Pay by card or cash on delivery, and cancel any order before it ships.
          </p>
        </div>

        <div>
          <h3 className='mb-3 text-sm font-semibold uppercase tracking-wide text-gray-900'>Shop</h3>
          <ul className='space-y-2'>
            <li><Link to='/productlist' className={linkCls}>All products</Link></li>
            {categories.slice(0, 5).map((c) => (
              <li key={c._id}><Link to={`/productlist/${c.slug}`} className={linkCls}>{c.name}</Link></li>
            ))}
          </ul>
        </div>

        <div id='Center'>
          <h3 className='mb-3 text-sm font-semibold uppercase tracking-wide text-gray-900'>My account</h3>
          <ul className='space-y-2'>
            <li><Link to='/profile' className={linkCls}>Profile & addresses</Link></li>
            <li><Link to='/orders' className={linkCls}>Order tracking</Link></li>
            <li><Link to='/wishlist' className={linkCls}>Wishlist</Link></li>
            <li><Link to='/cart' className={linkCls}>Cart</Link></li>
          </ul>
        </div>

        <div id='Right'>
          <h3 className='mb-3 text-sm font-semibold uppercase tracking-wide text-gray-900'>Contact</h3>
          <ul className='space-y-2 text-sm text-gray-600'>
            {SUPPORT_EMAIL && <li><a href={`mailto:${SUPPORT_EMAIL}`} className='hover:text-teal-700'><MailOutline fontSize='small' className='mr-2' />{SUPPORT_EMAIL}</a></li>}
            {SUPPORT_PHONE && <li><a href={`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`} className='hover:text-teal-700'><Phone fontSize='small' className='mr-2' />{SUPPORT_PHONE}</a></li>}
            {!SUPPORT_EMAIL && !SUPPORT_PHONE && <li>Questions about an order? Open it from <Link to='/orders' className='link'>My orders</Link>.</li>}
          </ul>
        </div>
      </div>
      <div className='border-t border-gray-100 py-4 text-center text-xs text-gray-500'>
        © {new Date().getFullYear()} {STORE_NAME}. All rights reserved.
      </div>
    </footer>
  )
}

export default Footer

import React, { useEffect, useRef, useState } from 'react'
import { Search, ShoppingCartOutlined, FavoriteBorderOutlined, PersonOutline, Menu, Close, KeyboardArrowDown } from '@mui/icons-material'
import { Badge } from '@mui/material'
import { useDispatch, useSelector } from "react-redux"
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { STORE_NAME } from '../config'
import { logout } from '../Redux/ApiCallsLogin'
import { useCategories } from '../hooks/useStoreData'
import { fullName } from '../utils/format'

const SearchBar = ({ onDone, autoFocus }) => {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [term, setTerm] = useState(params.get('search') || '')

  const submit = (e) => {
    e.preventDefault()
    const q = term.trim()
    navigate(q ? `/productlist?search=${encodeURIComponent(q)}` : '/productlist')
    onDone && onDone()
  }

  return (
    <form onSubmit={submit} role="search" className='flex w-full items-center rounded-lg border border-gray-300 bg-white focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-500/30'>
      <input
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        className='w-full rounded-lg border-none bg-transparent px-3 py-2 text-sm focus:outline-none'
        placeholder='Search products...'
        aria-label='Search products'
        autoFocus={autoFocus}
      />
      <button type='submit' className='px-3 text-gray-500 hover:text-teal-700' aria-label='Search'><Search fontSize='small' /></button>
    </form>
  )
}

const UserMenu = ({ user }) => {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const dispatch = useDispatch()
  const navigate = useNavigate()

  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [])

  const item = 'block px-4 py-2 text-sm text-gray-700 hover:bg-gray-50'
  return (
    <div className='relative' ref={ref}>
      <button type='button' onClick={() => setOpen((o) => !o)} aria-haspopup='menu' aria-expanded={open}
        className='flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-gray-100'>
        <span className='flex h-8 w-8 items-center justify-center rounded-full bg-teal-600 text-sm font-semibold uppercase text-white'>
          {(user.firstName || user.username || '?').charAt(0)}
        </span>
        <span className='hidden max-w-[8rem] truncate lg:inline'>{fullName(user)}</span>
        <KeyboardArrowDown fontSize='small' />
      </button>
      {open && (
        <div role='menu' className='absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg' onClick={() => setOpen(false)}>
          <div className='border-b border-gray-100 px-4 py-2'>
            <p className='truncate text-sm font-semibold'>{fullName(user)}</p>
            <p className='truncate text-xs text-gray-500'>{user.email}</p>
          </div>
          <Link role='menuitem' to='/profile' className={item}>My profile</Link>
          <Link role='menuitem' to='/orders' className={item}>My orders</Link>
          <Link role='menuitem' to='/wishlist' className={item}>Wishlist</Link>
          {user.isAdmin && <Link role='menuitem' to='/admin' className={`${item} font-semibold text-teal-700`}>Admin dashboard</Link>}
          <button role='menuitem' type='button' className={`${item} w-full border-t border-gray-100 text-left text-red-600`}
            onClick={() => { logout(dispatch); navigate('/') }}>
            Log out
          </button>
        </div>
      )}
    </div>
  )
}

const Navbar = () => {
  const cartCount = useSelector(state => state.cart.count || 0)
  const wishlistCount = useSelector(state => state.wishlist.items.length)
  const user = useSelector(state => state.user.currentUser)
  const dispatch = useDispatch()
  const { data: categories } = useCategories()
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  useEffect(() => { setMobileOpen(false) }, [location.pathname, location.search])

  const navLink = ({ isActive }) => `text-sm font-medium hover:text-teal-700 ${isActive ? 'text-teal-700' : 'text-gray-700'}`

  return (
    <header className='sticky top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur' id='Container'>
      <div className='container-page flex h-16 items-center gap-4' id='Wrapper'>
        <button type='button' className='-ml-2 rounded-lg p-2 md:hidden' aria-label='Open menu' aria-expanded={mobileOpen} onClick={() => setMobileOpen((o) => !o)}>
          {mobileOpen ? <Close /> : <Menu />}
        </button>

        <Link to="/" className='shrink-0' id='Logo'>
          <span className='text-xl font-bold tracking-tight sm:text-2xl'>{STORE_NAME}</span>
        </Link>

        <nav className='ml-4 hidden items-center gap-5 md:flex' aria-label='Main'>
          <NavLink to='/productlist' end className={navLink}>Shop</NavLink>
          {categories.slice(0, 3).map((c) => (
            <NavLink key={c._id} to={`/productlist/${c.slug}`} className={navLink}>{c.name}</NavLink>
          ))}
        </nav>

        <div className='mx-auto hidden max-w-md flex-1 md:block'>
          <SearchBar key={location.search} />
        </div>

        <div className='ml-auto flex items-center gap-1 sm:gap-2 md:ml-0' id='Right'>
          <Link to='/wishlist' className='rounded-lg p-2 hover:bg-gray-100' aria-label={`Wishlist (${wishlistCount} items)`}>
            <Badge badgeContent={wishlistCount} color='error' max={99}><FavoriteBorderOutlined /></Badge>
          </Link>
          <Link to="/cart" className='rounded-lg p-2 hover:bg-gray-100' aria-label={`Cart (${cartCount} items)`}>
            <Badge badgeContent={cartCount} color='primary' max={99}><ShoppingCartOutlined /></Badge>
          </Link>
          {user ? (
            <UserMenu user={user} />
          ) : (
            <div className='hidden items-center gap-2 sm:flex'>
              <Link to="/signin" className='btn-ghost btn-sm'>Sign in</Link>
              <Link to="/register" className='btn-primary btn-sm'>Register</Link>
            </div>
          )}
          {!user && (
            <Link to='/signin' className='rounded-lg p-2 hover:bg-gray-100 sm:hidden' aria-label='Sign in'><PersonOutline /></Link>
          )}
        </div>
      </div>

      {mobileOpen && (
        <div className='border-t border-gray-200 bg-white md:hidden'>
          <div className='container-page space-y-4 py-4'>
            <SearchBar autoFocus />
            <nav className='flex flex-col gap-1' aria-label='Mobile'>
              <Link to='/productlist' className='rounded-lg px-2 py-2 font-medium hover:bg-gray-50'>All products</Link>
              {categories.map((c) => (
                <Link key={c._id} to={`/productlist/${c.slug}`} className='rounded-lg px-2 py-2 hover:bg-gray-50'>{c.name}</Link>
              ))}
              {user ? (
                <>
                  <hr className='my-2' />
                  <Link to='/profile' className='rounded-lg px-2 py-2 hover:bg-gray-50'>My profile</Link>
                  <Link to='/orders' className='rounded-lg px-2 py-2 hover:bg-gray-50'>My orders</Link>
                  {user.isAdmin && <Link to='/admin' className='rounded-lg px-2 py-2 font-semibold text-teal-700 hover:bg-gray-50'>Admin dashboard</Link>}
                  <button type='button' className='rounded-lg px-2 py-2 text-left text-red-600 hover:bg-gray-50' onClick={() => logout(dispatch)}>Log out</button>
                </>
              ) : (
                <div className='mt-2 grid grid-cols-2 gap-2'>
                  <Link to='/signin' className='btn-outline'>Sign in</Link>
                  <Link to='/register' className='btn-primary'>Register</Link>
                </div>
              )}
            </nav>
          </div>
        </div>
      )}
    </header>
  )
}

export default Navbar

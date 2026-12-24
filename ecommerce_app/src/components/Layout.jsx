import React, { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Announcement from './Announcement'
import Navbar from './Navbar'
import Footer from './Footer'

// Shared page frame: announcement bar, navbar, page content, footer.
const Layout = () => {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  return (
    <div className='flex min-h-screen flex-col'>
      <Announcement />
      <Navbar />
      <main className='flex-1'>
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}

export default Layout

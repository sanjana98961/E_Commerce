import React from 'react'
import { Link } from 'react-router-dom'
import { useCategories } from '../hooks/useStoreData'
import CategoryItem from './CategoryItem'

const Categories = () => {
  const { data: all, loading } = useCategories()
  const categories = all.filter((c) => c.productCount > 0) // empty categories stay in the menus but not here

  if (!loading && categories.length === 0) return null

  return (
    <section id='Container' className='container-page mt-14'>
      <div className='mb-6 flex items-end justify-between'>
        <h2 className='text-2xl font-bold'>Shop by category</h2>
        <Link to='/productlist' className='link text-sm'>View all products</Link>
      </div>
      <div className='grid grid-cols-2 gap-4 md:grid-cols-3'>
        {loading
          ? Array.from({ length: 3 }, (_, i) => <div key={i} className='skeleton h-56 sm:h-72' />)
          : categories.slice(0, 6).map((item) => <CategoryItem key={item._id} item={item} />)}
      </div>
    </section>
  )
}

export default Categories

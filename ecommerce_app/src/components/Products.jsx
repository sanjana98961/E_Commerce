import React from 'react'
import { Link } from 'react-router-dom'
import ProductItem from './ProductItem'
import { productApi } from '../api'
import { useApi } from '../hooks/useApi'
import { ErrorState, ProductGridSkeleton } from './ui'

// Homepage product section: featured products, or the newest ones if none are featured.
const Products = ({ title = 'Featured products', limit = 8 }) => {
  const { data: products, loading, error, reload } = useApi(async () => {
    const featured = await productApi.list({ featured: 'true', limit })
    if (featured.products.length) return featured.products
    return (await productApi.list({ sort: 'newest', limit })).products
  }, [limit], { initialData: [] })

  if (!loading && !error && products.length === 0) return null

  return (
    <section className='container-page mt-14'>
      <div className='mb-6 flex items-end justify-between'>
        <h2 className='text-2xl font-bold'>{title}</h2>
        <Link to='/productlist' className='link text-sm'>Shop all</Link>
      </div>
      {loading ? (
        <ProductGridSkeleton count={limit} />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div id='Container' className='grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4'>
          {products.map((item) => <ProductItem item={item} key={item._id} />)}
        </div>
      )}
    </section>
  )
}

export default Products

import React from 'react'
import { Link } from 'react-router-dom'
import { imgFallback, PLACEHOLDER_IMG } from '../utils/format'

const CategoryItem = ({ item }) => {
  return (
    <Link to={`/productlist/${item.slug}`} id='Container' className='group relative block h-56 overflow-hidden rounded-xl sm:h-72'>
      <img
        id='Image'
        className='h-full w-full object-cover transition-transform duration-500 group-hover:scale-105'
        src={item.img || PLACEHOLDER_IMG}
        alt={item.name}
        onError={imgFallback}
        loading='lazy'
      />
      <div id='Info' className='absolute inset-0 flex flex-col items-center justify-center bg-black/30 p-4 text-center transition-colors group-hover:bg-black/40'>
        <h3 id='Title' className='mb-1 text-xl font-bold uppercase tracking-wide text-white sm:text-2xl'>{item.name}</h3>
        {item.productCount > 0 && <p className='mb-3 text-sm text-white/90'>{item.productCount} products</p>}
        <span id='Button' className='rounded-lg bg-white px-4 py-2 text-sm font-semibold text-gray-900'>SHOP NOW</span>
      </div>
    </Link>
  )
}

export default CategoryItem

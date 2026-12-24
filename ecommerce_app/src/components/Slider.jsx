import { ArrowLeftOutlined, ArrowRightOutlined } from '@mui/icons-material'
import React, { useEffect, useState } from 'react'
import { sliderItems } from '../dataArray';
import { Link } from 'react-router-dom';
import { imgFallback } from '../utils/format';

// Homepage hero banner. Slides advance on their own and pause while hovered.
const Slider = () => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = sliderItems.length;

  const handleClick = (direction) => {
    setSlideIndex((i) => (direction === "left" ? (i - 1 + count) % count : (i + 1) % count));
  };

  useEffect(() => {
    if (paused) return undefined;
    const t = setInterval(() => setSlideIndex((i) => (i + 1) % count), 6000);
    return () => clearInterval(t);
  }, [paused, count]);

  return (
    <section id='Container' className='relative w-full overflow-hidden' aria-roledescription='carousel' aria-label='Featured collections'
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <button type='button' onClick={() => handleClick("left")} id='ArrowLeft' aria-label='Previous slide'
        className='absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 shadow hover:bg-white'>
        <ArrowLeftOutlined />
      </button>
      <div id='Wrapper' className='flex transition-transform duration-700 ease-out' style={{ transform: `translateX(${slideIndex * -100}%)` }}>
        {sliderItems.map((item, i) => (
          <div key={item.id} id='Slide' className='flex min-h-[420px] w-full shrink-0 items-center md:h-[70vh]' style={{ backgroundColor: item.bg }}
            aria-hidden={i !== slideIndex}>
            <div id='ImgContainer' className='hidden h-full flex-1 md:block'>
              <img id='Image' className='h-full w-full object-cover' src={item.img} alt={item.title} onError={imgFallback} />
            </div>
            <div id='InfoContainer' className='flex-1 px-8 py-12 text-center md:px-16 md:text-left'>
              <h1 id='Title' className='text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl'>{item.title}</h1>
              <p id='Description' className='my-6 text-base font-medium tracking-wide text-gray-700 sm:text-lg'>{item.description}</p>
              <Link to="/productlist" id='Button' className='btn-dark px-8 py-3 text-base' tabIndex={i === slideIndex ? 0 : -1}>
                SHOP NOW
              </Link>
            </div>
          </div>
        ))}
      </div>
      <button type='button' onClick={() => handleClick("right")} id='ArrowRIght' aria-label='Next slide'
        className='absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 shadow hover:bg-white'>
        <ArrowRightOutlined />
      </button>
      <div className='absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2'>
        {sliderItems.map((item, i) => (
          <button key={item.id} type='button' aria-label={`Go to slide ${i + 1}`} onClick={() => setSlideIndex(i)}
            className={`h-2.5 rounded-full transition-all ${i === slideIndex ? 'w-6 bg-gray-900' : 'w-2.5 bg-gray-400'}`} />
        ))}
      </div>
    </section>
  )
}

export default Slider

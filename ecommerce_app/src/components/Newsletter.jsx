import { Send } from '@mui/icons-material'
import React, { useState } from 'react'
import { newsletterApi } from '../api'
import { getErrorMessage } from '../requestMethod'
import { toast } from './Toast'
import { Spinner } from './ui'

const Newsletter = () => {
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return toast.error('Enter a valid email address')
    setSending(true)
    try {
      const res = await newsletterApi.subscribe(email.trim())
      toast.success(res.message)
      setEmail('')
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <section id='Container' className='mt-16 bg-teal-50 px-4 py-14'>
      <div className='mx-auto max-w-2xl text-center'>
        <h2 id='Title' className='text-3xl font-bold sm:text-4xl'>Newsletter</h2>
        <p id='Desc' className='mt-3 text-gray-600'>Get timely updates on new arrivals and offers.</p>
        <form onSubmit={submit} className='mx-auto mt-6 flex max-w-lg gap-2'>
          <input
            id='Input'
            type='email'
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className='input flex-1'
            placeholder='Your email'
            aria-label='Your email'
            required
          />
          <button id='Button' type='submit' className='btn-primary' disabled={sending} aria-label='Subscribe'>
            {sending ? <Spinner className='h-4 w-4' /> : <Send fontSize='small' />}
            <span className='hidden sm:inline'>Subscribe</span>
          </button>
        </form>
      </div>
    </section>
  )
}

export default Newsletter

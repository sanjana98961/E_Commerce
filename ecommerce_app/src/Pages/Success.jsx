import React from 'react'
import { Navigate } from 'react-router-dom'

// The old /success page only said "payment successful" without checking anything.
// Confirmations now live at /order-confirmation/:id; this keeps old links working.
function Success() {
  return <Navigate to="/orders" replace />
}

export default Success

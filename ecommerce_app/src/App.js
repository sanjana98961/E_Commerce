import React, { useEffect } from 'react';
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import Layout from './components/Layout';
import { RequireAdmin, RequireAuth, GuestOnly } from './components/RouteGuards';
import { ToastContainer, toast } from './components/Toast';
import VoiceAssistant from './components/assistant/VoiceAssistant';
import Home from './Pages/Home';
import Login from './Pages/Login';
import Product from './Pages/Product';
import Register from './Pages/Register';
import ProductList from './Pages/productList';
import Cart from './Pages/Cart'
import Success from './Pages/Success';
import Wishlist from './Pages/Wishlist';
import Checkout from './Pages/Checkout';
import OrderConfirmation from './Pages/OrderConfirmation';
import Orders from './Pages/Orders';
import OrderDetails from './Pages/OrderDetails';
import Profile from './Pages/Profile';
import NotFound from './Pages/NotFound';
import AdminLayout from './Pages/admin/AdminLayout';
import Dashboard from './Pages/admin/Dashboard';
import AdminProducts from './Pages/admin/AdminProducts';
import AdminProductForm from './Pages/admin/AdminProductForm';
import AdminCategories from './Pages/admin/AdminCategories';
import AdminOrders from './Pages/admin/AdminOrders';
import AdminOrderDetail from './Pages/admin/AdminOrderDetail';
import AdminUsers from './Pages/admin/AdminUsers';
import { userApi } from './api';
import { updateUser } from './Redux/Useredux';
import { fetchCart } from './Redux/Cartredux';
import { fetchWishlist } from './Redux/wishlistRedux';

// On page load, refresh a saved session from the server: this picks up role or profile
// changes, loads the cart and wishlist, and logs out an expired token. (A fresh login
// loads the cart itself, after merging the guest cart; see Redux/ApiCallsLogin.js.)
const useSessionSync = () => {
  const dispatch = useDispatch();
  const hasUser = useSelector((state) => Boolean(state.user.currentUser));

  useEffect(() => {
    if (!hasUser) return;
    userApi.me().then((me) => dispatch(updateUser(me))).catch(() => {});
    dispatch(fetchCart());
    dispatch(fetchWishlist());
    // Only on first mount: PersistGate has already restored the session by then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
};

// Tell the user when the server ends their session (expired token, password changed elsewhere).
const useSessionExpiryNotice = () => {
  const user = useSelector((state) => state.user.currentUser);
  const prev = React.useRef(user);
  useEffect(() => {
    if (prev.current && !user && localStorage.getItem('sessionExpired')) {
      toast.info('Your session has ended. Please sign in again.');
      localStorage.removeItem('sessionExpired');
    }
    prev.current = user;
  }, [user]);
};

function App() {
  useSessionSync();
  useSessionExpiryNotice();

  return (
    <Router>
      <Routes>
        <Route path="/signin" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/login" element={<Navigate to="/signin" replace />} />
        <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />

        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/productlist" element={<ProductList />} />
          <Route path="/productlist/:category" element={<ProductList />} />
          <Route path="/product/:id" element={<Product />} />
          <Route path="/product" element={<Navigate to="/productlist" replace />} />
          <Route path='/cart' element={<Cart />} />
          <Route path='/success' element={<Success />} />

          <Route element={<RequireAuth />}>
            <Route path='/wishlist' element={<Wishlist />} />
            <Route path='/checkout' element={<Checkout />} />
            <Route path='/order-confirmation/:id' element={<OrderConfirmation />} />
            <Route path='/orders' element={<Orders />} />
            <Route path='/orders/:id' element={<OrderDetails />} />
            <Route path='/profile' element={<Profile />} />
          </Route>

          <Route path='/admin' element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
            <Route index element={<Dashboard />} />
            <Route path='products' element={<AdminProducts />} />
            <Route path='products/new' element={<AdminProductForm />} />
            <Route path='products/:id/edit' element={<AdminProductForm />} />
            <Route path='categories' element={<AdminCategories />} />
            <Route path='orders' element={<AdminOrders />} />
            <Route path='orders/:id' element={<AdminOrderDetail />} />
            <Route path='users' element={<AdminUsers />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      <VoiceAssistant />
      <ToastContainer />
    </Router>
  );
}

export default App;

import cartReducer, { addToCart, resolveOption, updateCartQuantity } from './Redux/Cartredux';
import { configureStore } from '@reduxjs/toolkit';
import userReducer, { logout } from './Redux/Useredux';

// Guest cart logic runs entirely in the browser, so it is worth testing on its own.
const makeStore = () => configureStore({ reducer: { cart: cartReducer, user: userReducer } });
const tee = { _id: 'p1', title: 'Tee', img: '', price: 200, stock: 3, size: [], color: ['black'] };
const shirt = { _id: 'p2', title: 'Shirt', img: '', price: 500, stock: 10, size: ['M', 'L'], color: [] };

test('size/colour rule: one option is automatic, several need a choice', () => {
  expect(resolveOption([], undefined)).toEqual({ value: '' });
  expect(resolveOption(['black'], undefined)).toEqual({ value: 'black' });
  expect(resolveOption(['M', 'L'], undefined)).toEqual({ error: 'required' });
  expect(resolveOption(['M', 'L'], 'L')).toEqual({ value: 'L' });
});

test('guest cart merges lines, totals and respects stock', async () => {
  const store = makeStore();
  await store.dispatch(addToCart({ product: tee, quantity: 2 }));
  await store.dispatch(addToCart({ product: tee, quantity: 1 }));
  let cart = store.getState().cart;
  expect(cart.items).toHaveLength(1);
  expect(cart.items[0].color).toBe('black');
  expect(cart.count).toBe(3);
  expect(cart.subtotal).toBe(600);

  const tooMany = await store.dispatch(addToCart({ product: tee, quantity: 1 }));
  expect(tooMany.payload).toMatch(/Only 3/);

  const noSize = await store.dispatch(addToCart({ product: shirt }));
  expect(noSize.payload).toBe('Please select a size');

  await store.dispatch(updateCartQuantity({ itemId: cart.items[0]._id, quantity: 1 }));
  cart = store.getState().cart;
  expect(cart.subtotal).toBe(200);

  store.dispatch(logout());
  expect(store.getState().cart.items).toHaveLength(0);
});

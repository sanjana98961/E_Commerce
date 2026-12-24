# E-Commerce Store

React (CRA, Redux Toolkit, Tailwind) frontend in `ecommerce_app/` and an Express + MongoDB API in `ECOMMERCE_API/`.

## Run it locally

**API**

```bash
cd ECOMMERCE_API
cp .env.template .env        # then fill in MONGO_URL and JWT_SECRET (see comments in the file)
npm install
npm run migrate              # once, only if the database has data from the first version of the app
npm run create-admin -- --email=you@example.com --username=admin --password=YourStrongPass1
npm run dev                  # http://localhost:2000
```

**Frontend**

```bash
cd ecommerce_app
cp .env.example .env.local   # REACT_APP_API_URL defaults to http://localhost:2000/api/
npm install
npm start                    # http://localhost:3000
```

## Features

- **Accounts:** register, log in and log out. Passwords are hashed with bcrypt and sessions use JWTs. Users can edit their profile, change their password (which signs out other devices) and keep an address book.
- **Catalogue:** search, category pages, colour, size, price and in-stock filters, sorting, pagination and stock badges.
- **Cart:** works for guests in the browser and is merged into the account at login. Logged-in carts are stored on the server. Stock limits are checked on the server.
- **Wishlist:** add and remove products, and move items to the cart.
- **Checkout:** saved or new address, then Cash on Delivery or card (Stripe Checkout). Prices, totals and stock are always computed on the server. Each order gets a unique number like `ORD-20261224-7F3K9Q`.
- **Orders:** order history, order details with a tracking timeline, cancellation before shipping (paid card orders are refunded) and retrying an unfinished card payment.
- **Admin (`/admin`):** dashboard, products, inventory, categories, orders (status updates) and users (roles). Every admin API call checks the role on the server.

## Payments

Cash on Delivery works with no setup. To enable card payments:

1. Set `STRIPE_SECRET` (a `sk_test_...` key while testing) in `ECOMMERCE_API/.env` and restart the API.
2. Optionally, add a webhook endpoint in the Stripe dashboard pointing to `https://<your-api>/api/checkout/webhook`. Use the events `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `checkout.session.expired`, and put its signing secret in `STRIPE_WEBHOOK_SECRET`. Without the webhook, payments are still confirmed when the customer returns to the site, and unpaid orders release their stock after `PAYMENT_WINDOW_MINUTES`.

An order is only marked paid after the server confirms the payment with Stripe.

## Tests

```bash
cd ECOMMERCE_API && npm test   # API end-to-end tests on an in-memory MongoDB with a fake Stripe client
cd ecommerce_app && npm test   # guest-cart unit tests
```

## Deploying

- API: set the variables from `.env.template` on your host. Set `CLIENT_URL` to the deployed frontend URL (it controls CORS and the Stripe redirect links).
- Frontend: set `REACT_APP_API_URL` to the deployed API's `/api/` URL **at build time**, then serve `build/` with SPA fallback (all paths go to `index.html`).

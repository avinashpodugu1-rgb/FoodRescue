# FoodRescue

Individual academic project for sharing surplus food between donors and recipients to reduce food waste. Node 20+ required (`engines.node >= 20`).

## Live Deployment

- **App URL:** https://foodrescue-mauve.vercel.app
- **Hosted on:** Vercel (Vercel Services in `vercel.json`, routing `/` to the React/Vite frontend and `/api/*` to the Express backend connected to MongoDB Atlas).
- **Access note:** If Vercel Deployment Protection is enabled on the project, sign in with the owning Vercel account (or disable Vercel Authentication in **Project Settings → Deployment Protection** to make it public).

## How to Use the Web Page

1. **Register or Log In**
   - Open the app and click **Create account** to register a new **Donor** or **Recipient** (name up to 80 characters, password 8–72 characters).
   - Switch back to **Login** and sign in with your email and password (sessions last 2 hours; if a token expires, you are automatically signed out with `"Session expired. Please log in again."`).

2. **Donor Workflow (Sharing Surplus Food)**
   - Under **Donate food**, enter the food name, category, quantity (servings), pickup location (up to 100 characters each), and a future **Available until** date/time, then click **Save listing**.
   - On any of your listings under **Food listings**, you can:
     - **Edit** or **Close listing** while its status is `Available`.
     - **Upload image** with a PNG or JPEG file under 2 MB.
     - Search listings using the **Search food or location** input.
   - Under **Donation requests**, see incoming requests with the requester's name (`Requested by ...`):
     - On `Pending` requests, click **Accepted** or **Rejected**.
     - On `Accepted` requests (which mark the listing `Reserved`), click **Collected** once picked up, or **Cancel** to cancel acceptance and return an unexpired listing back to `Available`.

3. **Recipient Workflow (Claiming Food)**
   - Browse or search unexpired `Available` listings under **Food listings**.
   - Enter the number of **Servings** (up to the listing's quantity) and click **Request food**.
   - Track your requests under **Donation requests**, including pickup `location` and `availableUntil` time.
   - Click **Cancel request** on any `Pending` request you no longer need.

4. **Admin Workflow (Monitoring & Reporting)**
   - Log in with the configured `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
   - View all listings (expired `Available` listings are labeled `Expired`), close any `Available` listing if needed, review registered **Users**, and click **Download CSV report** to download `donations.csv`.

## Tech Stack

- **Backend:** Node.js, Express, SQLite (`sqlite` / `sqlite3`, default) or MongoDB (`mongoose`), `bcryptjs`, `jsonwebtoken`, `multer`, `helmet`, `express-rate-limit`, `dotenv`
- **Frontend:** React 18, Vite 6

## Features by Role

- **Donor:** Register/login; create, edit, and close food listings (with future expiry and PNG/JPEG image upload under 2 MB); view requests with recipient names; accept or reject pending requests; cancel an accepted request (which returns an unexpired listing to `Available`); mark accepted requests as `Collected`.
- **Recipient:** Register/login; browse and search unexpired `Available` listings; submit serving requests; view request status alongside pickup `location` and `availableUntil`; cancel own `Pending` requests (`Cancelled`).
- **Admin:** Login via configured credentials; view all users and listings; close available listings; download the CSV donations report.

## Setup & Running

### Development (two terminals)

1. **Backend:**
   ```bash
   cd backend
   npm install
   copy .env.example .env   # Linux/macOS: cp .env.example .env
   ```
   Edit `JWT_SECRET` and `ADMIN_PASSWORD` in `backend/.env` to strong private values, then start the server:
   ```bash
   npm start        # or: npm run dev (uses node --watch server.js)
   ```
2. **Frontend:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open the URL Vite prints (typically `http://localhost:5173`).

### Production Build

Build the frontend static bundle and serve everything from the Express backend:

```bash
cd frontend
npm run build
```

Then start the backend (`cd backend && npm start` or `node backend/server.js` from the project root) and open `http://localhost:3000` — the backend serves `frontend/dist` directly.

### Switching to MongoDB

SQLite (`backend/foodrescue.db`) is the default. To use MongoDB, start MongoDB or use Atlas, set `DB_TYPE=mongo` and `MONGO_URI` in `backend/.env`, restart the backend, and register fresh users (the SQLite and MongoDB databases are independent; no migration is performed).

## API Endpoints

Base URL: `http://localhost:3000/api` (Bearer JWT in `Authorization` header for authenticated routes).

| Method | Path | Role | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a `Donor` or `Recipient` (`name` <= 80 chars, `password` 8-72 chars) |
| `POST` | `/api/auth/login` | Public | Authenticate and receive a 2h JWT (rate-limited: 10 attempts / 15 min) |
| `GET` | `/api/auth/me` | Authenticated | Return current user profile |
| `GET` | `/api/food` | Authenticated | List food (`Available` unexpired for Recipients, own for Donors, all for Admin; supports `category`, `location`, `status`, `search`) |
| `POST` | `/api/food` | `Donor` | Create a food listing (`foodName`, `category`, `location` <= 100 chars, positive integer `quantity`, future ISO `availableUntil`) |
| `GET` | `/api/food/:id` | Authenticated | Fetch a single listing (Admin, owning Donor, or Recipient if available & unexpired) |
| `PUT` | `/api/food/:id` | `Donor` | Update an `Available` listing with no `Pending` requests |
| `DELETE` | `/api/food/:id` | `Donor`, `Admin` | Soft-close an `Available` listing (`Closed`) and reject its `Pending` requests |
| `POST` | `/api/requests` | `Recipient` | Request servings from an available listing |
| `GET` | `/api/requests/my` | Authenticated | List relevant requests (includes `recipientName` for Donor/Admin; `location` and `availableUntil` for Recipient) |
| `PUT` | `/api/requests/:id/status` | `Donor`, `Recipient` | Donor: `Pending -> Accepted/Rejected`, `Accepted -> Collected/Rejected`; Recipient: `Pending -> Cancelled` |
| `POST` | `/api/food/:id/image` | `Donor` | Upload PNG or JPEG image (< 2 MB, field `image`) |
| `GET` | `/api/images/:name` | Public | Stream uploaded food image (`X-Content-Type-Options: nosniff`) |
| `GET` | `/api/admin/users` | `Admin` | List all registered users (without password hashes) |
| `GET` | `/api/reports/donations` | `Admin` | Download CSV report (`Food`, `Category`, `Location`, `Donor`, `Quantity`, `Status`, `Available Until`, `Created At`, `Requests count`, `Collected by`) with CSV-injection protection |

## Database Schema

- **`users`**: `id`, `name`, `email` (unique), `passwordHash`, `role` (`'Donor' | 'Recipient' | 'Admin'`)
- **`food`**: `id`, `donorId`, `foodName`, `category`, `quantity` (> 0), `location`, `availableUntil` (ISO timestamp), `status` (`'Available' | 'Reserved' | 'Collected' | 'Closed'`), `createdAt`, `image`
- **`requests`**: `id`, `listingId`, `recipientId`, `requestedQuantity` (> 0), `status` (`'Pending' | 'Accepted' | 'Rejected' | 'Cancelled' | 'Collected'`), `createdAt`

## Key Behaviours

- **Cancellation:** Donors can cancel an `Accepted` request (`Accepted -> Rejected`); if the listing has not expired, its status returns to `Available`. Recipients can cancel their own `Pending` requests (`Pending -> Cancelled`).
- **Expiry:** Listings whose `availableUntil` has passed while still `Available` are displayed as `Expired` in the UI, and any `Pending` requests on expired listings are automatically marked `Rejected` when listings or requests are read.
- **Richer CSV Report:** `GET /reports/donations` includes `Food`, `Category`, `Location`, `Donor`, `Quantity`, `Status`, `Available Until`, `Created At`, `Requests count`, and `Collected by` in both SQLite and MongoDB modes.
- **Security & Validation:** `helmet` security headers, `/api/auth/login` rate limiting, constant-time dummy `bcrypt` comparison for unknown emails, strict length/type validation (`400`), and clear upload error messages (`Image must be under 2 MB`, `Unexpected upload field`).

## Testing

End-to-end verification was run in SQLite mode against a test `.env`, covering:
- Registration, login, listing creation/editing, request creation, acceptance, donor cancellation of an accepted request (verifying the listing returned to `Available`), recipient cancellation of a pending request, and collection.
- Richer 10-column CSV report download and admin user listing.
- API error handling across `400` (malformed `listingId`, oversized > 2 MB upload, fake/non-image upload, unexpected upload field, length/validation limits), `401` (invalid credentials, expired JWT), `403` (role/ownership checks), `404` (missing resource/route), and `409` (duplicate email/active request).
- Production frontend bundle build (`cd frontend && npm run build`).

## Limitations

Classroom single-server prototype, not production-ready. Search/filter is performed in JavaScript after database reads; MongoDB uses Mongoose CRUD rather than database-side text search. Reports load rows before streaming CSV. Images store generated filenames only and are publicly readable by URL; replacing an image removes the previous file. No separate image deletion, user editing, or account removal. No React Router (single dashboard with role-based views). No food safety certification. Database operations across multiple records are not transactional.

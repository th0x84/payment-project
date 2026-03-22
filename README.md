# Revolut Pay – E2E Checkout Demo

A full-stack demo application showcasing the **Revolut Pay** payment integration. It features a checkout page selling a Manchester City jersey, powered by the Revolut Pay widget, a Node.js backend for secure order creation, and webhook-based order status tracking — all running in Docker.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Project Structure](#project-structure)
- [How It Works](#how-it-works)
  - [Checkout Flow](#checkout-flow)
  - [Webhook Flow](#webhook-flow)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Setup](#setup)
  - [Running the App](#running-the-app)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Tech Stack](#tech-stack)

---

## Architecture Overview

```
+-----------------------------------------------------------------------+
|  Docker Compose                                                       |
|                                                                       |
|  +-------------------+   +-------------------+   +-----------------+  |
|  |    Frontend        |   |    Backend         |   |    Tunnel        |  
|  |    (Nginx)         |   |    (Express)       |   |    (smee.io)     |  
|  |                    |   |                    |   |                  |  
|  |  Static HTML/CSS   |-->|  /api/config       |   |  Forwards        |  
|  |  + Revolut Pay     |   |  /api/orders       |   |  webhooks from   |  
|  |    SDK widget      |   |  /api/webhooks     |<--|  Revolut to      |  
|  |                    |   |                    |   |  localhost       |  
|  |  Port: 8080        |   |  Port: 3001        |   |                  |  
|  +-------------------+   +-------------------+   +-----------------+  |
|                                    |                                  |
|                                    v                                  |
|                          +-------------------+                        |
|                          |  In-Memory Store   |                       |
|                          |  (Order Status)    |                       |
|                          +-------------------+                        |
+-----------------------------------------------------------------------+
                                     ^
                                     | Webhooks
                                     |
                          +----------------------+
                          |   Revolut Sandbox    |
                          |   Merchant API       |
                          +----------------------+
```

**Three Docker services work together:**

| Service      | Image           | Role                                                        | Port      |
|--------------|-----------------|-------------------------------------------------------------|-----------|
| **frontend** | `nginx:alpine`  | Serves the static checkout page with the Revolut Pay widget | `8080:80` |
| **backend**  | `node:18-alpine`| Express API for order creation, config, and webhook handling| `3001`    |
| **tunnel**   | `node:18-alpine`| smee.io client that forwards Revolut webhooks to localhost  | —         |

---

## Project Structure

```
revolut-pay/
├── docker-compose.yml          # Orchestrates all three services
├── README.md                   # This file
│
├── backend/
│   ├── Dockerfile              # Node.js 18 Alpine image
│   ├── .env                    # Actual environment variables (git-ignored)
│   ├── .example.env            # Documented example with working keys
│   ├── package.json            # Express, cors, dotenv dependencies
│   ├── server.js               # Main API server (orders, config, webhooks)
│   └── webhook-setup.js        # One-time script to register a webhook with Revolut
│
└── frontend/
    ├── Dockerfile              # Nginx Alpine image
    ├── index.html              # Checkout page with Revolut Pay SDK
    ├── app.js                  # Widget initialization, order flow, modal logic
    ├── style.css               # Responsive checkout UI styling
    └── images/
        └── jersey.png          # Product image
```

---

## How It Works

### Checkout Flow

```
Customer                    Frontend (Browser)              Backend (Express)           Revolut API
    │                              │                              │                         │
    │  1. Opens page               │                              │                         │
    │────────────────────────────▶ │                              │                         │
    │                              │  2. GET /api/config          │                         │
    │                              │────────────────────────────▶ │                         │
    │                              │  ◀── { publicKey }           │                         │
    │                              │                              │                         │
    │                              │  3. Initialize SDK           │                         │
    │                              │     with publicKey           │                         │
    │                              │                              │                         │
    │  4. Clicks "Revolut Pay"     │                              │                         │
    │────────────────────────────▶ │                              │                         │
    │                              │  5. POST /api/orders         │                         │
    │                              │     { amount, currency }     │                         │
    │                              │────────────────────────────▶ │                         │
    │                              │                              │  6. POST /api/1.0/orders│
    │                              │                              │────────────────────────▶│
    │                              │                              │  ◀── { id, public_id }  │
    │                              │  ◀── { public_id }           │                         │
    │                              │                              │                         │
    │                              │  7. Revolut Pay popup /      │                         │
    │  ◀───────── redirect ────────│     redirect for payment     │                         │
    │                              │                              │                         │
    │  8. Payment completes        │                              │                         │
    │────── redirect back ────────▶│                              │                         │
    │                              │  9. Show success/failure     │                         │
    │  ◀───── modal ───────────────│     modal from URL params    │                         │
```

**Key details:**
- The frontend fetches the **public key** from the backend (never hardcoded in client code)
- Orders are created **server-side** using the secret key for security
- After payment, Revolut redirects back with `?payment=success` or `?payment=failure`
- The frontend reads the URL parameter on page load and shows the appropriate modal

### Webhook Flow

```
Revolut API                 smee.io                     Backend (Express)         In-Memory Store
    │                          │                              │                         │
    │  1. Payment event        │                              │                         │
    │    (ORDER_COMPLETED)     │                              │                         │
    │────────────────────────▶ │                              │                         │
    │                          │  2. Forward to localhost     │                         │
    │                          │────────────────────────────▶ │                         │
    │                          │                              │  3. Verify HMAC-SHA256  │
    │                          │                              │     signature           │
    │                          │                              │                         │
    │                          │                              │  4. Update order status │
    │                          │                              │────────────────────────▶│
    │                          │                              │     PENDING → COMPLETED │
    │                          │  ◀── 200 OK                  │                         │
```

**Key details:**
- Revolut sends webhook events to a public [smee.io](https://smee.io) URL
- The **tunnel** service forwards these events to the backend running on `localhost`
- The backend verifies the webhook signature using `HMAC-SHA256` with the webhook signing secret
- Order status is updated in the in-memory `Map` store

---

## Getting Started

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and Docker Compose installed
- No other services running on ports **3001** and **8080**

### Setup

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd revolut-pay
   ```

2. **Create the environment file:**
   ```bash
   cp backend/.example.env backend/.env
   ```
   > The `.example.env` ships with pre-configured working keys. See [Environment Variables](#environment-variables) for details.

### Running the App

```bash
# Build and start all services
docker compose up --build -d

# View live logs from all containers
docker compose logs -f
```

Once running, open **http://localhost:8080** in your browser.

### Stopping the App

```bash
docker compose down
```

### Rebuilding After Code Changes

```bash
docker compose down && docker compose up --build -d
```

---

## Environment Variables

All variables are configured in `backend/.env` (copy from `backend/.example.env`).

| Variable                  | Description                                                             |
|---------------------------|-------------------------------------------------------------------------|
| `REVOLUT_SECRET_KEY`      | Server-side API key for authenticating with the Revolut Merchant API    |
| `REVOLUT_PUBLIC_KEY`      | Client-side key sent to the frontend to initialize the Revolut Pay SDK  |
| `REVOLUT_WEBHOOK_SECRET`  | Signing secret for verifying webhook HMAC-SHA256 signatures             |
| `BACKEND_PORT`            | Port the Express server listens on (default: `3001`)                    |
| `FRONTEND_PORT`           | Port the Nginx frontend is mapped to on localhost (default: `8080`)     |

> ⚠️ The keys in `.example.env` are fully functional for E2E testing in sandbox mode. Changing them (e.g. merchant API keys, webhook secret) will require additional setup — see the `.example.env` file for full details.

---

## API Reference

### `GET /api/config`

Returns the public key for the frontend to initialize the Revolut Pay SDK.

**Response:** `{ "publicKey": "pk_..." }`

---

### `POST /api/orders`

Creates a new order via the Revolut Merchant API.

**Request body:**
```json
{ "amount": 9199, "currency": "GBP" }
```
> Amount is in minor units (e.g. `9199` = £91.99)

**Response:** Full order object from Revolut (includes `id`, `public_id`, `state`, etc.)

---

### `GET /api/orders/:id/status`

Returns the current status of an order from the in-memory store.

**Response:** `{ "id": "order-uuid", "status": "COMPLETED" }`

Possible statuses: `PENDING`, `COMPLETED`, `FAILED`, `CANCELLED`, `NOT_FOUND`

---

### `PATCH /api/orders/:id/cancel`

Logs a checkout abandonment event.

**Request body:** `{ "dropOffState": "payment_method_selection" }`

---

### `POST /api/webhooks`

Receives and verifies webhook events from Revolut. Not called directly — events are forwarded by the smee.io tunnel. Verifies the `revolut-signature` header using HMAC-SHA256 before updating order status.

---

## Tech Stack

| Layer      | Technology                           |
|------------|--------------------------------------|
| Frontend   | Vanilla HTML, CSS, JavaScript        |
| Backend    | Node.js 18, Express 5, dotenv        |
| Payment    | Revolut Pay SDK (`embed.js`)         |
| Webhooks   | HMAC-SHA256 verification via smee.io |
| Containers | Docker, Docker Compose, Nginx        |

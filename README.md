# Revolut Pay Checkout Demo

Full-stack demo of a Revolut Pay integration. A checkout page for a Manchester City jersey, with a Node.js backend handling order creation and webhook verification, all running in Docker.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Project Structure](#project-structure)
- [How It Works](#how-it-works)
- [Getting Started](#getting-started)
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

| Service      | Image           | Role                                                        | Port      |
|--------------|-----------------|-------------------------------------------------------------|-----------|
| **frontend** | `nginx:alpine`  | Serves the static checkout page with the Revolut Pay widget | `8080:80` |
| **backend**  | `node:18-alpine`| Express API for order creation, config, and webhook handling| `3001`    |
| **tunnel**   | `node:18-alpine`| smee.io client that forwards Revolut webhooks to localhost  | —         |

---

## Project Structure

```
revolut-pay/
├── docker-compose.yml
├── README.md
│
├── backend/
│   ├── Dockerfile
│   ├── .env                 # git-ignored
│   ├── .example.env         # copy this to .env
│   ├── package.json
│   ├── server.js            # main API server
│   └── webhook-setup.js     # one-time webhook registration script
│
└── frontend/
    ├── Dockerfile
    ├── index.html
    ├── app.js
    ├── style.css
    └── images/
        └── jersey.png
```

---

## How It Works

### Checkout Flow

1. Page loads, frontend fetches the public key from `GET /api/config`
2. Revolut Pay SDK initializes with that key
3. User clicks the Revolut Pay button
4. Frontend calls `POST /api/orders` to create an order server-side
5. Revolut opens a popup/redirect for the user to complete payment
6. After payment, Revolut redirects back with `?payment=success`, `?payment=failure`, or `?payment=cancel`
7. Frontend reads the URL param and shows the appropriate result modal

### Webhook Flow

1. Revolut sends a webhook event (e.g. `ORDER_COMPLETED`) to the smee.io URL
2. The tunnel container forwards it to the backend at `/api/webhooks`
3. Backend verifies the HMAC-SHA256 signature using the webhook secret
4. If valid, updates the order status in the in-memory store

---

## Getting Started

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and Docker Compose
- Ports **3001** and **8080** available

### Setup

1. Clone the repo and cd into it:
   ```bash
   git clone <repository-url>
   cd revolut-pay
   ```

2. Copy the example env file:
   ```bash
   cp backend/.example.env backend/.env
   ```
   The included keys are pre-configured and work out of the box.

### Run

```bash
docker compose up --build -d
```

Open **http://localhost:8080** in your browser.

### Logs

```bash
docker compose logs -f
```

### Stop

```bash
docker compose down
```

### Rebuild after changes

```bash
docker compose down && docker compose up --build -d
```

---

## Environment Variables

Configured in `backend/.env` (copy from `backend/.example.env`).

| Variable                  | Description                                                             |
|---------------------------|-------------------------------------------------------------------------|
| `REVOLUT_SECRET_KEY`      | Server-side API key for authenticating with the Revolut Merchant API    |
| `REVOLUT_PUBLIC_KEY`      | Client-side key sent to the frontend to initialize the Revolut Pay SDK  |
| `REVOLUT_WEBHOOK_SECRET`  | Signing secret for verifying webhook HMAC-SHA256 signatures             |
| `BACKEND_PORT`            | Port the Express server listens on (default: `3001`)                    |
| `FRONTEND_PORT`           | Port the Nginx frontend is mapped to on localhost (default: `8080`)     |

> The keys in `.example.env` are fully functional for sandbox testing. If you swap them, you'll need to re-register the webhook and update your smee.io tunnel URL.

---

## API Reference

### `GET /api/config`

Returns the public key for initializing the Revolut Pay SDK.

**Response:** `{ "publicKey": "pk_..." }`

---

### `POST /api/orders`

Creates an order via the Revolut Merchant API.

**Request body:**
```json
{ "amount": 9199, "currency": "GBP" }
```
Amount is in minor units (9199 = £91.99).

**Response:** Order object from Revolut (includes `id`, `public_id`, `state`, etc.)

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

Receives and verifies webhook events from Revolut. Events are forwarded by the smee.io tunnel. Verifies the `revolut-signature` header using HMAC-SHA256 before updating order status.

---

## Tech Stack

| Layer      | Technology                           |
|------------|--------------------------------------|
| Frontend   | Vanilla HTML, CSS, JavaScript        |
| Backend    | Node.js 18, Express 5, dotenv        |
| Payment    | Revolut Pay SDK (`embed.js`)         |
| Webhooks   | HMAC-SHA256 verification via smee.io |
| Containers | Docker, Docker Compose, Nginx        |

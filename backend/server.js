const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
require("dotenv").config();

const app = express();
const PORT = process.env.BACKEND_PORT || 3001;

app.use(cors());

// need raw body for webhook signature verification
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf.toString();
    },
  }),
);

const REVOLUT_SECRET_KEY = process.env.REVOLUT_SECRET_KEY;
const REVOLUT_PUBLIC_KEY = process.env.REVOLUT_PUBLIC_KEY;
const REVOLUT_WEBHOOK_SECRET = process.env.REVOLUT_WEBHOOK_SECRET;

// quick in-memory store for order statuses
const orders = new Map();

app.get("/api/config", (req, res) => {
  res.json({ publicKey: REVOLUT_PUBLIC_KEY });
});

app.post("/api/orders", async (req, res) => {
  try {
    const { amount, currency } = req.body;

    const response = await fetch(
      "https://sandbox-merchant.revolut.com/api/1.0/orders",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${REVOLUT_SECRET_KEY}`,
          "Revolut-Api-Version": "2023-09-01",
        },
        body: JSON.stringify({ amount, currency }),
      },
    );

    if (!response.ok) {
      throw new Error(`Revolut API error: ${response.statusText}`);
    }

    const orderData = await response.json();
    orders.set(orderData.id, "PENDING");
    console.log(`[orders] created: ${orderData.id}`);

    res.json(orderData);
  } catch (error) {
    console.error("Order creation failed:", error);
    res.status(500).json({ error: "Failed to create order" });
  }
});

app.get("/api/orders/:id/status", (req, res) => {
  const status = orders.get(req.params.id) || "NOT_FOUND";
  res.json({ id: req.params.id, status });
});

app.patch("/api/orders/:id/cancel", (req, res) => {
  const orderId = req.params.id;
  const dropOffState = req.body.dropOffState || "unknown";

  console.log(
    `[orders] cancel event — order ${orderId} dropped off at: ${dropOffState}`,
  );
  orders.set(orderId, "CANCELLED");

  res.status(200).json({ message: "Cancellation logged successfully" });
});

// webhook handler
app.post("/api/webhooks", (req, res) => {
  console.log("[webhook] received event:", req.body);
  if (!REVOLUT_WEBHOOK_SECRET) {
    console.error("Webhook secret not configured!");
    return res.status(500).send("Server misconfiguration");
  }

  const signatureHeader = req.headers["revolut-signature"];
  const timestampHeader = req.headers["revolut-request-timestamp"];

  if (!signatureHeader || !timestampHeader) {
    console.warn("Missing webhook headers, rejecting");
    return res.status(401).send("Unauthorized");
  }

  let signature = "";
  if (signatureHeader.startsWith("v1=")) {
    signature = signatureHeader.substring(3);
  }

  if (!signature) {
    console.warn("Bad signature format");
    return res.status(401).send("Unauthorized");
  }

  const payloadString = req.rawBody || JSON.stringify(req.body);
  const payloadToSign = `v1.${timestampHeader}.${payloadString}`;

  const expectedSignature = crypto
    .createHmac("sha256", REVOLUT_WEBHOOK_SECRET)
    .update(payloadToSign)
    .digest("hex");

  if (expectedSignature !== signature) {
    console.error("Signature mismatch, rejecting");
    return res.status(401).send("Unauthorized");
  }

  const event = req.body;
  console.log(`[webhook] verified: ${event.event} for order ${event.order_id}`);

  if (event.event === "ORDER_COMPLETED" || event.event === "ORDER_AUTHORISED") {
    orders.set(event.order_id, "COMPLETED");
  } else if (
    event.event === "ORDER_PAYMENT_DECLINED" ||
    event.event === "ORDER_PAYMENT_FAILED"
  ) {
    orders.set(event.order_id, "FAILED");
  }

  res.status(200).send("OK");
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});

const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
require("dotenv").config();

const app = express();
const PORT = process.env.BACKEND_PORT || 3001;

// Middlewares
app.use(cors());
// Preserve raw body for webhook verification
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

// In-memory state (Database alternative for this task)
const ordersState = new Map();

//  Config Endpoint
app.get("/api/config", (req, res) => {
  res.json({ publicKey: REVOLUT_PUBLIC_KEY });
});

// 2. Create Order Endpoint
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

    // Save to memory map
    ordersState.set(orderData.id, "PENDING");
    console.log(`✅ Order created successfully: ${orderData.id}`);

    res.json(orderData);
  } catch (error) {
    console.error("Order creation failed:", error);
    res.status(500).json({ error: "Failed to create order" });
  }
});

// 3. Order Status Endpoint
app.get("/api/orders/:id/status", (req, res) => {
  const status = ordersState.get(req.params.id) || "NOT_FOUND";
  res.json({ id: req.params.id, status });
});

// 4. Cancel Order Endpoint (NEW - Analyzes dropOffState)
app.patch("/api/orders/:id/cancel", (req, res) => {
  const orderId = req.params.id;
  const dropOffState = req.body.dropOffState || "unknown";

  console.log(`\n=========================================`);
  console.log(`📉 CHECKOUT ABANDONED (CANCEL EVENT)`);
  console.log(`   Order ID: ${orderId}`);
  console.log(`   Drop-off State: ${dropOffState}`);
  console.log(`=========================================\n`);

  // Update our source of truth
  ordersState.set(orderId, "CANCELLED");

  res.status(200).json({ message: "Cancellation logged successfully" });
});

// 5. Secure Webhooks Endpoint
app.post("/api/webhooks", (req, res) => {
  if (!REVOLUT_WEBHOOK_SECRET) {
    console.error("❌ CRITICAL: REVOLUT_WEBHOOK_SECRET is missing.");
    return res.status(500).send("Server misconfiguration");
  }

  const signatureHeader = req.headers["revolut-signature"];
  const timestampHeader = req.headers["revolut-request-timestamp"];

  if (!signatureHeader || !timestampHeader) {
    console.warn("⚠️ 401 Reject: Missing signature or timestamp headers.");
    return res.status(401).send("Unauthorized");
  }

  let signature = "";
  if (signatureHeader.startsWith("v1=")) {
    signature = signatureHeader.substring(3);
  }

  if (!signature) {
    console.warn("⚠️ 401 Reject: Invalid signature format.");
    return res.status(401).send("Unauthorized");
  }

  const payloadString = req.rawBody || JSON.stringify(req.body);
  const payloadToSign = `v1.${timestampHeader}.${payloadString}`;

  const expectedSignature = crypto
    .createHmac("sha256", REVOLUT_WEBHOOK_SECRET)
    .update(payloadToSign)
    .digest("hex");

  if (expectedSignature !== signature) {
    console.error("🚨 401 Reject: SIGNATURE MISMATCH!");
    return res.status(401).send("Unauthorized");
  }

  const event = req.body;
  console.log(`\n=========================================`);
  console.log(`🔒 SUCCESS! Authentic Webhook verified!`);
  console.log(`   Event: ${event.event}`);
  console.log(`   Order ID: ${event.order_id}`);
  console.log(`=========================================\n`);

  if (event.event === "ORDER_COMPLETED" || event.event === "ORDER_AUTHORISED") {
    ordersState.set(event.order_id, "COMPLETED");
  } else if (event.event === "ORDER_FAILED") {
    ordersState.set(event.order_id, "FAILED");
  }

  res.status(200).send("OK");
});

app.listen(PORT, () => {
  console.log(`🚀 Backend running on port ${PORT}`);
});

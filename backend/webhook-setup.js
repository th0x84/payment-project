// backend/setup-webhook.js
require("dotenv").config();

const REVOLUT_SECRET_KEY = process.env.REVOLUT_SECRET_KEY;

// 1. We use the exact localtunnel URL we defined in our docker-compose.yml
const TUNNEL_URL = "https://smee.io/Ol9PBgOanpyX1q";

async function setupWebhook() {
  if (!REVOLUT_SECRET_KEY) {
    console.error("❌ Error: REVOLUT_SECRET_KEY is missing from .env");
    process.exit(1);
  }

  console.log(`📡 Attempting to register Webhook URL: ${TUNNEL_URL}`);

  try {
    const response = await fetch(
      "https://sandbox-merchant.revolut.com/api/1.0/webhooks",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${REVOLUT_SECRET_KEY}`,
          "Revolut-Api-Version": "2023-09-01",
        },
        body: JSON.stringify({
          url: TUNNEL_URL,
          events: ["ORDER_COMPLETED", "ORDER_FAILED"],
        }),
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error("❌ Failed to create webhook:", errorData);
      return;
    }

    const data = await response.json();
    console.log("✅ Webhook successfully registered with Revolut!");
    console.log("-------------------------------------------------");
    console.log("🚨 COPY THIS SIGNING SECRET INTO YOUR .env FILE 🚨");
    console.log(`REVOLUT_WEBHOOK_SECRET=${data.signing_secret}`);
    console.log("-------------------------------------------------");
  } catch (error) {
    console.error("❌ Network error:", error);
  }
}

setupWebhook();

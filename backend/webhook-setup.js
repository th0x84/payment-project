// This script registers a webhook with Revolut to receive payment events.
// Run this script once to set up the webhook and get the signing secret.
// Make sure to add the REVOLUT_SECRET_KEY to your .env file before running.

require("dotenv").config();

const REVOLUT_SECRET_KEY = process.env.REVOLUT_SECRET_KEY;

// This URL is provided by smee.io and will forward events to your local server.
// In production, replace this with your actual public URL.
const TUNNEL_URL = "https://smee.io/Ol9PBgOanpyX1q";

async function setupWebhook() {
  if (!REVOLUT_SECRET_KEY) {
    console.error("REVOLUT_SECRET_KEY is missing from .env");
    process.exit(1);
  }

  console.log(`Registering webhook at: ${TUNNEL_URL}`);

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
          events: [
            "ORDER_COMPLETED",
            "ORDER_PAYMENT_FAILED",
            "ORDER_PAYMENT_DECLINED",
          ],
        }),
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error("Failed to create webhook:", errorData);
      return;
    }

    const data = await response.json();
    console.log("Webhook registered successfully.");
    console.log("Save this signing secret to your .env:");
    console.log(`REVOLUT_WEBHOOK_SECRET=${data.signing_secret}`);
  } catch (error) {
    console.error("Network error:", error);
  }
}

setupWebhook();

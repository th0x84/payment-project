const amountInput = document.getElementById("amount");
const checkoutBtn = document.getElementById("start-checkout-btn");
const revolutPayContainer = document.getElementById("revolut-pay-button");
let revolutPayInstance = null;

const SHIPPING_COST = 2.0; // Static shipping cost

// --- MODAL CONTROLLER ---
function showModal(isSuccess, message) {
  const modal = document.getElementById("result-modal");
  const icon = document.getElementById("modal-icon");
  const title = document.getElementById("modal-title");
  const messageEl = document.getElementById("modal-message");

  if (isSuccess) {
    icon.textContent = "✅";
    title.textContent = "Payment Successful!";
    title.style.color = "#2e7d32"; // Success Green
  } else {
    icon.textContent = "❌";
    title.textContent = "Payment Failed";
    title.style.color = "#c62828"; // Error Red
  }

  messageEl.textContent = message;

  // Trigger animation
  modal.classList.remove("hidden");
  setTimeout(() => {
    modal.classList.add("show");
  }, 10);
}

// Close Modal Listener
document.getElementById("close-modal-btn").addEventListener("click", () => {
  const modal = document.getElementById("result-modal");
  modal.classList.remove("show");
  setTimeout(() => {
    modal.classList.add("hidden");
  }, 300);
});
// ------------------------

// Step 1: Initialize Widget on Load
async function initRevolutPay() {
  try {
    // Fetch Public Key dynamically from backend
    const configRes = await fetch("http://localhost:3001/api/config");
    const { publicKey } = await configRes.json();

    // Initialize Revolut Payments SDK (for deferred order creation with public key)
    const { revolutPay } = await RevolutCheckout.payments({
      locale: "en",
      mode: "sandbox",
      publicToken: publicKey,
    });

    // Unhide the container BEFORE mounting so the SDK can calculate dimensions
    checkoutBtn.classList.add("hidden");
    revolutPayContainer.classList.remove("hidden");

    // Mount the Revolut Pay button
    revolutPay.mount(revolutPayContainer, {
      createOrder: async () => {
        // Get amount from UI and add shipping
        const itemAmount = parseFloat(amountInput.value);
        const totalAmount = Math.round((itemAmount + SHIPPING_COST) * 100);

        // Request backend to securely create order
        const response = await fetch("http://localhost:3001/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: totalAmount,
            currency: "GBP",
          }),
        });

        if (!response.ok) throw new Error("Failed to create order");
        const orderData = await response.json();
        console.log(orderData);

        // Return the order's public_id to the widget to finalize checkout
        return { publicId: orderData.public_id };
      },

      onSuccess: () => {
        showModal(
          true,
          "Thank you for your order! Your Man City jersey is being prepared for shipment.",
        );
      },
      onError: (error) => {
        showModal(
          false,
          "There was an issue processing your payment: " + error.message,
        );
      },
      onCancel: () => {
        console.log("User cancelled the payment process.");
      },
    });
  } catch (error) {
    console.error("Initialization Error:", error);
    checkoutBtn.classList.remove("hidden");
    revolutPayContainer.classList.add("hidden");
    checkoutBtn.textContent = "Error loading checkout.";
  }
}

// Wait for the Revolut SDK to fully load (embed.js is loaded asynchronously)
function waitForSDK(timeout = 10000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      if (typeof RevolutCheckout !== "undefined" && typeof RevolutCheckout.payments === "function") {
        resolve();
      } else if (Date.now() - start > timeout) {
        reject(new Error("Revolut SDK failed to load within timeout"));
      } else {
        setTimeout(check, 100);
      }
    };
    check();
  });
}

waitForSDK().then(initRevolutPay).catch((error) => {
  console.error("SDK Load Error:", error);
  checkoutBtn.textContent = "Error loading checkout.";
});

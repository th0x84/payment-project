const amountInput = document.getElementById("amount");
const checkoutBtn = document.getElementById("start-checkout-btn");
const revolutPayContainer = document.getElementById("revolut-pay-button");

const SHIPPING_COST = 2.0; // Static shipping cost
const BASE_URL = window.location.origin + window.location.pathname;

// --- MODAL CONTROLLER ---
// type: 'success' | 'error' | 'cancel'
function showModal(type, message) {
  const modal = document.getElementById("result-modal");
  const icon = document.getElementById("modal-icon");
  const title = document.getElementById("modal-title");
  const messageEl = document.getElementById("modal-message");

  if (type === "success") {
    modal.className = "modal-overlay modal-success";
    icon.textContent = "✅";
    title.textContent = "Payment Successful!";
  } else if (type === "cancel") {
    modal.className = "modal-overlay modal-cancel";
    icon.textContent = "⚠️";
    title.textContent = "Payment Not Completed";
  } else {
    modal.className = "modal-overlay modal-error";
    icon.textContent = "❌";
    title.textContent = "Payment Failed";
  }

  messageEl.textContent = message;

  // Trigger animation (remove hidden, then add show for CSS transition)
  modal.classList.remove("hidden");
  setTimeout(() => {
    modal.classList.add("show");
  }, 10);
}

// Close Modal (shared logic)
function closeModal() {
  const modal = document.getElementById("result-modal");
  modal.classList.remove("show");
  setTimeout(() => {
    modal.classList.add("hidden");
    window.history.replaceState({}, "", BASE_URL);
  }, 300);
}

// Close via "Continue Shopping" button
document.getElementById("close-modal-btn").addEventListener("click", closeModal);

// Close via ✕ button
document.getElementById("close-modal-x").addEventListener("click", closeModal);

// Close via backdrop click (clicking outside modal content)
document.getElementById("result-modal").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) closeModal();
});

// --- CHECK URL PARAMS ON PAGE LOAD (handles redirect return) ---
function checkPaymentResult() {
  const params = new URLSearchParams(window.location.search);
  const paymentStatus = params.get("payment");

  if (paymentStatus === "success") {
    showModal(
      "success",
      "Thank you for your order! Your Man City jersey is being prepared for shipment.",
    );
    return true;
  } else if (paymentStatus === "failure") {
    showModal(
      "error",
      "There was an issue processing your payment. Please try again or contact support.",
    );
    return true;
  } else if (paymentStatus === "cancel") {
    showModal(
      "cancel",
      "Your payment was not completed. You can try again whenever you're ready.",
    );
    return true;
  }
  return false;
}

// Run on page load — show modal if returning from a redirect
checkPaymentResult();
// ------------------------

// Initialize Widget
async function initRevolutPay() {
  try {
    // Fetch Public Key dynamically from backend
    const configRes = await fetch("http://localhost:3001/api/config");
    const { publicKey } = await configRes.json();

    // Initialize Revolut Payments SDK
    const { revolutPay } = await RevolutCheckout.payments({
      locale: "en",
      mode: "sandbox",
      publicToken: publicKey,
    });

    // Unhide the container BEFORE mounting so the SDK can calculate dimensions
    checkoutBtn.classList.add("hidden");
    revolutPayContainer.classList.remove("hidden");

    // Mount the Revolut Pay button with redirect URLs for reliable post-payment handling
    revolutPay.mount(revolutPayContainer, {
      createOrder: async () => {
        const itemAmount = parseFloat(amountInput.value);
        const totalAmount = Math.round((itemAmount + SHIPPING_COST) * 100);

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
        console.log("Order created:", orderData);

        return { publicId: orderData.public_id };
      },

      // Redirect URLs — Revolut redirects back here after payment
      redirectUrls: {
        success: BASE_URL + "?payment=success",
        failure: BASE_URL + "?payment=failure",
        cancel: BASE_URL + "?payment=cancel",
      },

      // Fallback callbacks — fire if the SDK uses popup mode instead of redirect
      onSuccess() {
        showModal(
          "success",
          "Thank you for your order! Your Man City jersey is being prepared for shipment.",
        );
      },
      onError(error) {
        showModal(
          "error",
          "There was an issue processing your payment: " + error.message,
        );
      },
      onCancel() {
        showModal(
          "cancel",
          "Your payment was not completed. You can try again whenever you're ready.",
        );
      },
    });
  } catch (error) {
    console.error("Initialization Error:", error);
    checkoutBtn.classList.remove("hidden");
    revolutPayContainer.classList.add("hidden");
    checkoutBtn.textContent = "Error loading checkout.";
  }
}

// Wait for the Revolut SDK to fully load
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

const amountInput = document.getElementById("amount");
const checkoutBtn = document.getElementById("start-checkout-btn");
const revolutPayContainer = document.getElementById("revolut-pay-button");

const SHIPPING_COST = 2.0;
const BASE_URL = window.location.origin + window.location.pathname;
let lastOrderId = null;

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
  modal.classList.remove("hidden");
  setTimeout(() => {
    modal.classList.add("show");
  }, 10);
}

function closeModal() {
  const modal = document.getElementById("result-modal");
  modal.classList.remove("show");
  setTimeout(() => {
    modal.classList.add("hidden");
    window.history.replaceState({}, "", BASE_URL);
  }, 300);
}

document.getElementById("close-modal-btn").addEventListener("click", closeModal);
document.getElementById("close-modal-x").addEventListener("click", closeModal);
document.getElementById("result-modal").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) closeModal();
});

// check URL params on load (handles redirect back from Revolut)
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
    const storedOrderId = sessionStorage.getItem("currentOrderId");
    const dropOffState = params.get("_rp_dos") || "unknown";
    if (storedOrderId) {
      fetch(`http://localhost:3001/api/orders/${storedOrderId}/cancel`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dropOffState }),
      }).catch((err) => console.error("Failed to log cancellation:", err));
      sessionStorage.removeItem("currentOrderId");
    }
    showModal(
      "cancel",
      "Your payment was not completed. You can try again whenever you're ready.",
    );
    return true;
  }
  return false;
}

checkPaymentResult();

async function initRevolutPay() {
  try {
    const configRes = await fetch("http://localhost:3001/api/config");
    const { publicKey } = await configRes.json();

    const { revolutPay } = await RevolutCheckout.payments({
      locale: "en",
      mode: "sandbox",
      publicToken: publicKey,
    });

    // swap the loading button for the actual pay button
    checkoutBtn.classList.add("hidden");
    revolutPayContainer.classList.remove("hidden");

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
        lastOrderId = orderData.id;
        sessionStorage.setItem("currentOrderId", orderData.id);
        console.log("Order created:", orderData);

        return { publicId: orderData.public_id };
      },

      redirectUrls: {
        success: BASE_URL + "?payment=success",
        failure: BASE_URL + "?payment=failure",
        cancel: BASE_URL + "?payment=cancel",
      },

      // these fire if the SDK uses popup mode instead of full redirect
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
      onCancel(dropOffState) {
        if (lastOrderId) {
          fetch(`http://localhost:3001/api/orders/${lastOrderId}/cancel`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dropOffState: dropOffState || "unknown" }),
          }).catch((err) => console.error("Failed to log cancellation:", err));
        }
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

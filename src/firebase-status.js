import { analyticsPromise, messagingPromise } from "./firebase.js";

const statusElement = document.getElementById("firebaseStatus");

async function reportFirebaseReadiness() {
  try {
    const [analytics, messaging] = await Promise.all([
      analyticsPromise,
      messagingPromise
    ]);

    if (statusElement) {
      statusElement.textContent =
        "Firebase SDK initialized. Analytics: " +
        (analytics ? "available" : "not available in this browser") +
        ". Push messaging: " +
        (messaging ? "supported; notification setup still required" : "not available in this browser");
    }
  } catch (error) {
    console.error("Firebase initialization issue:", error);
    if (statusElement) {
      statusElement.textContent = "Firebase initialization needs attention. Firebase Authentication is active; Supabase provides protected school records.";
    }
  }
}

reportFirebaseReadiness();

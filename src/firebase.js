import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getAnalytics, isSupported } from "firebase/analytics";
import { getMessaging, isSupported as isMessagingSupported } from "firebase/messaging";

const firebaseConfig = {
  apiKey: "AIzaSyBOGC4c4vGOUK-3yLGoa5TSrjrjB6OTy218",
  authDomain: "schoolconnect-kenya.firebaseapp.com",
  projectId: "schoolconnect-kenya",
  storageBucket: "schoolconnect-kenya.firebasestorage.app",
  messagingSenderId: "821721098755",
  appId: "1:821721098755:web:1295924e308ca82403fc36",
  measurementId: "G-63QVEM6DMB"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export const analyticsPromise = isSupported()
  .then((supported) => supported ? getAnalytics(app) : null)
  .catch(() => null);

export const messagingPromise = isMessagingSupported()
  .then((supported) => supported ? getMessaging(app) : null)
  .catch(() => null);

export default app;

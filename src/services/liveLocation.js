// services/liveLocation.js
import { doc, setDoc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../config/firebase";

export async function pushLiveLocation(driverId, data) {
  if (!driverId) return;
  try {
    await setDoc(
      doc(db, "driverLocations", driverId),
      { ...data, updatedAt: serverTimestamp() },
      { merge: true }
    );
  } catch (err) {
    console.warn("pushLiveLocation failed:", err);
  }
}

export async function clearLiveLocation(driverId) {
  if (!driverId) return;
  try {
    await deleteDoc(doc(db, "driverLocations", driverId));
  } catch (err) {
    console.warn("clearLiveLocation failed:", err);
  }
}

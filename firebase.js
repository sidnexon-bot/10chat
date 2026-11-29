// Firebase – stejný projekt a stejné přihlášení jako 10base, 10space, 10korun a Marek (base-39f52).
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js"
import {
  getDatabase, ref, onValue, onChildAdded, onChildChanged, onChildRemoved, set, push, update, remove, get,
  query, orderByKey, orderByChild, limitToLast, startAt, endAt, endBefore, serverTimestamp, increment, onDisconnect
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-database.js"
import {
  getAuth, signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js"

const firebaseConfig = {
  apiKey: "AIzaSyAjDCB3gpqytTHnG7zKLKJGXMNeW5vyC_I",
  authDomain: "base-39f52.firebaseapp.com",
  databaseURL: "https://base-39f52-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "base-39f52",
  storageBucket: "base-39f52.firebasestorage.app",
  messagingSenderId: "20753597026",
  appId: "1:20753597026:web:bec0c5a784492206f3c73b"
}

const app = initializeApp(firebaseConfig)
const db = getDatabase(app)
const auth = getAuth(app)

export {
  db, auth, ref, onValue, onChildAdded, onChildChanged, onChildRemoved, set, push, update, remove, get,
  query, orderByKey, orderByChild, limitToLast, startAt, endAt, endBefore, serverTimestamp, increment, onDisconnect,
  signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider, onAuthStateChanged, signOut
}

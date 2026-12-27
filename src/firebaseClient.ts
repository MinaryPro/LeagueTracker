import { initializeApp, type FirebaseOptions } from 'firebase/app'
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'

// Authentication persistence is managed by Firebase, independently of the local tracker.
export default function googleClient(options: FirebaseOptions) {
  const auth = getAuth(initializeApp(options, 'minary'))
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  return {
    subscribe(callback: (user: typeof auth.currentUser) => void) {
      return onAuthStateChanged(auth, callback)
    },
    signIn: () => signInWithPopup(auth, provider),
    signOut: () => signOut(auth),
  }
}

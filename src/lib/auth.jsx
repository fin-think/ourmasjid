import { createContext, useContext, useEffect, useState } from 'react';
import { onIdTokenChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, firebaseReady } from './firebase.js';

const AuthContext = createContext(null);

// Simpan pengguna, peranan (dari custom claims) dan masjid yang dipilih
export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: firebaseReady, user: null, roles: {}, masjidId: null });

  useEffect(() => {
    if (!firebaseReady) return;
    return onIdTokenChanged(auth, async (user) => {
      if (!user) return setState({ loading: false, user: null, roles: {}, masjidId: null });
      const token = await user.getIdTokenResult();
      const roles = token.claims.m || {};
      const saved = localStorage.getItem('masjidId');
      const masjidId = saved && roles[saved] ? saved : Object.keys(roles)[0] || null;
      setState({ loading: false, user, roles, masjidId });
    });
  }, []);

  const value = {
    ...state,
    role: state.masjidId ? state.roles[state.masjidId] : null,
    login: (email, password) => signInWithEmailAndPassword(auth, email, password),
    logout: () => signOut(auth),
    pickMasjid: (id) => {
      localStorage.setItem('masjidId', id);
      setState((s) => ({ ...s, masjidId: id }));
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

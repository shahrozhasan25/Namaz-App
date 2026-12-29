import { useEffect, useRef, useState } from 'react';
import { getAuth, onAuthStateChanged, signInWithCredential, GoogleAuthProvider, signOut } from '@react-native-firebase/auth';
import { getFirestore, doc, getDoc, setDoc } from '@react-native-firebase/firestore';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

GoogleSignin.configure({ webClientId: '994801632395-04pkvv6o4m5aa94vgt2kk2i4moj0mest.apps.googleusercontent.com' });
const FIELDS = ['since', 'log', 'custom', 'mulk', 'mulkHour', 'hanafi', 'before']; // location stays on the phone
const pick = s => Object.fromEntries(FIELDS.filter(k => s[k] !== undefined).map(k => [k, s[k]]));
const EMPTY = () => ({ since: Date.now(), log: {}, custom: [], mulk: {} });

function merge(local, cloud) {
  const log = { ...cloud.log };
  for (const d in local.log) log[d] = { ...log[d], ...local.log[d] };
  const custom = [...new Map([...(local.custom ?? []), ...(cloud.custom ?? [])].map(c => [c.id, c])).values()];
  return { ...local, ...cloud, since: Math.min(local.since, cloud.since ?? local.since), log, custom, mulk: { ...cloud.mulk, ...local.mulk } };
}

export function useCloud(s, setS) {
  const [user, setUser] = useState(null);
  const [message, setMessage] = useState('');
  const ready = useRef(null); // uid whose cloud copy has been read; no upload before that
  const loaded = !!s;

  useEffect(() => onAuthStateChanged(getAuth(), u => { ready.current = null; setUser(u); }), []);

  const restore = async u => {
    try {
      const cloud = (await getDoc(doc(getFirestore(), 'users', u.uid))).data();
      ready.current = u.uid;
      setS(local => {
        const mine = !local.owner || local.owner === u.uid ? local : { ...local, ...EMPTY() }; // never mix two accounts
        return { ...(cloud ? merge(mine, cloud) : mine), owner: u.uid };
      });
      setMessage('Backup on hai.');
    } catch (e) {
      setMessage(`Backup se connect nahi ho saka: ${e.code ?? e.message}`);
    }
  };

  useEffect(() => { if (user && loaded && ready.current !== user.uid) restore(user); }, [user, loaded]);

  useEffect(() => {
    if (!user || !s || ready.current !== user.uid || s.owner !== user.uid) return;
    setDoc(doc(getFirestore(), 'users', user.uid), pick(s)).catch(e => setMessage(`Backup save nahi hua: ${e.code ?? e.message}`));
  }, [s]);

  const login = async () => {
    try {
      if (user) return restore(user);
      await GoogleSignin.hasPlayServices();
      const r = await GoogleSignin.signIn();
      if (r.type === 'cancelled') return;
      await signInWithCredential(getAuth(), GoogleAuthProvider.credential(r.data.idToken));
    } catch (e) {
      setMessage(`Login nahi hua: ${e.code ?? e.message}`);
    }
  };
  const logout = async () => { await GoogleSignin.signOut(); await signOut(getAuth()); setMessage(''); };
  return { user, message, login, logout };
}

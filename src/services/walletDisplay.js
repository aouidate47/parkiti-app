import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth } from '../config/firebase';
const key = uid => `wallet-display:${auth.app.options.projectId}:${uid}`;
export const safeDisplay = value => ({
  lastFour: /^\d{4}$/.test(value?.lastFour || '') ? value.lastFour : '',
  expiry: /^(0[1-9]|1[0-2])\/\d{2}$/.test(value?.expiry || '') ? value.expiry : '',
});
export function useWalletDisplay(uid) {
  const [display, setDisplay] = useState({lastFour:'',expiry:''});
  useFocusEffect(useCallback(() => {
    let active = true;
    setDisplay({lastFour:'',expiry:''});
    if (uid) AsyncStorage.getItem(key(uid)).then(raw => {
      if (active && raw) setDisplay(safeDisplay(JSON.parse(raw)));
    }).catch(() => {});
    return () => { active = false; };
  }, [uid]));
  const save = async value => {
    if (!uid) throw new Error('Connexion requise.');
    const safe = safeDisplay(value);
    await AsyncStorage.setItem(key(uid), JSON.stringify(safe));
    setDisplay(safe);
  };
  return {display, save};
}

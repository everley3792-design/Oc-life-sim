import { createContext, useContext } from 'react';
import { DEFAULT_PREFS, type Prefs } from '../platform/storage';

export const PrefsContext = createContext<{ prefs: Prefs; setPrefs: (p: Prefs) => void }>({ prefs: DEFAULT_PREFS, setPrefs: () => undefined });
export const usePrefs = () => useContext(PrefsContext);

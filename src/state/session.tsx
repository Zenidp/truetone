import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import type { Prediction, Reading, TryOn } from '../types';

/**
 * One run of the app is one session: a photo, what the two analysers read from
 * it, the palette that follows, and the try-ons that were rendered. Kept in
 * memory deliberately — a face reading should not outlive the app.
 */
interface SessionValue {
  reading: Reading | null;
  predictions: Prediction[];
  tryOns: TryOn[];
  setReading: (r: Reading | null) => void;
  setPredictions: (p: Prediction[]) => void;
  addTryOn: (t: TryOn) => void;
  reset: () => void;
}

const Ctx = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [reading, setReading] = useState<Reading | null>(null);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [tryOns, setTryOns] = useState<TryOn[]>([]);

  const addTryOn = useCallback((t: TryOn) => {
    // Re-running a garment replaces its render rather than stacking a second.
    setTryOns((prev) => [...prev.filter((x) => x.garmentId !== t.garmentId), t]);
  }, []);

  const reset = useCallback(() => {
    setReading(null);
    setPredictions([]);
    setTryOns([]);
  }, []);

  const value = useMemo(
    () => ({ reading, predictions, tryOns, setReading, setPredictions, addTryOn, reset }),
    [reading, predictions, tryOns, addTryOn, reset]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession must be used inside <SessionProvider>');
  return v;
}

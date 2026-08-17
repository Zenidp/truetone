import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { Baseline, Measurement, Prediction } from '../types';

/**
 * One run of the app is one session: a photo, its baseline skin reading, the
 * predictions the engine made, and the measurements that came back. Kept in
 * memory deliberately — nothing here should outlive the user closing the app.
 */
interface SessionValue {
  baseline: Baseline | null;
  predictions: Prediction[];
  measurements: Measurement[];
  setBaseline: (b: Baseline | null) => void;
  setPredictions: (p: Prediction[]) => void;
  addMeasurement: (m: Measurement) => void;
  reset: () => void;
}

const Ctx = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);

  const addMeasurement = useCallback((m: Measurement) => {
    // Re-running the same garment replaces the old reading rather than stacking.
    setMeasurements((prev) => [...prev.filter((x) => x.garmentId !== m.garmentId), m]);
  }, []);

  const reset = useCallback(() => {
    setBaseline(null);
    setPredictions([]);
    setMeasurements([]);
  }, []);

  const value = useMemo(
    () => ({ baseline, predictions, measurements, setBaseline, setPredictions, addMeasurement, reset }),
    [baseline, predictions, measurements, addMeasurement, reset]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession must be used inside <SessionProvider>');
  return v;
}

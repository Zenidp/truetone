import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { tryOnGarment } from '../src/api/client';
import { garmentById } from '../src/data/catalog';
import { verdictLabel } from '../src/logic/colorEngine';
import { useSession } from '../src/state/session';
import { CONCERN_LABEL } from '../src/ui/labels';
import { deltaColor, signed, theme } from '../src/ui/theme';
import type { ConcernKey } from '../src/types';

export default function TryOn() {
  const { fileId, garments } = useLocalSearchParams<{ fileId: string; garments: string }>();
  const { baseline, predictions, measurements, addMeasurement } = useSession();

  const [current, setCurrent] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const started = useRef(false);

  const ids = (garments ?? '').split(',').filter(Boolean);

  useEffect(() => {
    if (started.current || !baseline || !fileId) return;
    started.current = true;

    (async () => {
      // Sequential on purpose: these are billed jobs, and a failure partway
      // through should not leave three more already in flight.
      for (const id of ids) {
        setCurrent(id);
        try {
          const m = await tryOnGarment(fileId, id, baseline.skin);
          addMeasurement(m);
        } catch (e) {
          setErrors((prev) => ({ ...prev, [id]: (e as Error).message }));
        }
      }
      setCurrent(null);
      setDone(true);
    })();
  }, [baseline, fileId]);

  if (!baseline) {
    return (
      <View style={s.empty}>
        <Text style={s.emptyText}>Start from a photo first.</Text>
      </View>
    );
  }

  const ranked = [...measurements].sort((a, b) => b.overall - a.overall);
  const winner = ranked[0];

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      {done && winner ? (
        <View style={s.verdict}>
          <Text style={s.eyebrow}>MEASURED RESULT</Text>
          <Text style={s.verdictTitle}>
            {garmentById(winner.garmentId)?.name} did the most for your skin.
          </Text>
          <Text style={s.verdictBody}>
            Skin AI re-scored every render. This one moved your readings {signed(winner.overall)}{' '}
            overall against your baseline — the others are below, with what each one changed.
          </Text>
        </View>
      ) : null}

      {ids.map((id) => {
        const g = garmentById(id);
        if (!g) return null;

        const m = measurements.find((x) => x.garmentId === id);
        const p = predictions.find((x) => x.garmentId === id);
        const err = errors[id];
        const isCurrent = current === id;

        return (
          <View key={id} style={s.card}>
            <View style={s.cardHead}>
              <View style={[s.swatch, { backgroundColor: g.hex }]} />
              <View style={{ flex: 1 }}>
                <Text style={s.cardName}>{g.name}</Text>
                {p ? (
                  <Text style={s.predicted}>
                    Predicted {signed(p.score)} · {verdictLabel(p.score)}
                  </Text>
                ) : null}
              </View>
              {m ? (
                <View style={s.overallPill}>
                  <Text style={[s.overallNum, { color: deltaColor(m.overall) }]}>
                    {signed(m.overall)}
                  </Text>
                  <Text style={s.overallCap}>measured</Text>
                </View>
              ) : null}
            </View>

            {isCurrent ? (
              <View style={s.busy}>
                <ActivityIndicator color={theme.color.accent} />
                <Text style={s.busyText}>
                  Rendering with Apparel VTO, then re-reading your skin…
                </Text>
              </View>
            ) : null}

            {err ? (
              <View style={s.error}>
                <Text style={s.errorText}>{err}</Text>
              </View>
            ) : null}

            {m ? (
              <>
                <View style={s.pair}>
                  <View style={s.pairCol}>
                    <Image source={{ uri: baseline.photoUri }} style={s.pairImg} />
                    <Text style={s.pairCap}>Before</Text>
                  </View>
                  <View style={s.pairCol}>
                    <Image source={{ uri: m.imageUrl }} style={s.pairImg} />
                    <Text style={s.pairCap}>Wearing {g.name}</Text>
                  </View>
                </View>

                <View style={s.deltas}>
                  {(Object.keys(m.deltas) as ConcernKey[]).map((k) => {
                    const d = m.deltas[k] ?? 0;
                    return (
                      <View key={k} style={s.deltaRow}>
                        <Text style={s.deltaName}>{CONCERN_LABEL[k]}</Text>
                        <Text style={[s.deltaVal, { color: deltaColor(d) }]}>{signed(d)}</Text>
                      </View>
                    );
                  })}
                </View>

                <Text style={s.deltaNote}>
                  Positive means the concern eased once this garment was on you.
                </Text>
              </>
            ) : null}
          </View>
        );
      })}

      {!done && !current ? (
        <View style={s.busy}>
          <ActivityIndicator color={theme.color.accent} />
          <Text style={s.busyText}>Starting…</Text>
        </View>
      ) : null}

      <View style={{ height: theme.space(10) }} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  content: { padding: theme.space(5), gap: theme.space(4) },
  empty: { flex: 1, backgroundColor: theme.color.bg, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: theme.color.textDim },

  eyebrow: { ...theme.font.label, color: theme.color.textFaint, marginBottom: theme.space(2) },
  verdict: {
    backgroundColor: theme.color.surfaceLift,
    borderRadius: theme.radius.lg,
    padding: theme.space(5),
    borderWidth: 1,
    borderColor: theme.color.border,
  },
  verdictTitle: { ...theme.font.title, color: theme.color.text, marginBottom: theme.space(2) },
  verdictBody: { ...theme.font.body, fontSize: 14, color: theme.color.textDim },

  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.lg,
    padding: theme.space(4),
    gap: theme.space(3),
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: theme.space(3) },
  swatch: { width: 40, height: 40, borderRadius: theme.radius.sm },
  cardName: { ...theme.font.body, fontSize: 16, fontWeight: '700', color: theme.color.text },
  predicted: { ...theme.font.mono, fontSize: 11, color: theme.color.textFaint, marginTop: 2 },
  overallPill: { alignItems: 'flex-end' },
  overallNum: { fontSize: 22, fontWeight: '700' },
  overallCap: { ...theme.font.label, fontSize: 9, color: theme.color.textFaint },

  busy: { flexDirection: 'row', alignItems: 'center', gap: theme.space(3), paddingVertical: theme.space(3) },
  busyText: { ...theme.font.body, fontSize: 13, color: theme.color.textDim, flex: 1 },

  error: {
    padding: theme.space(3),
    borderRadius: theme.radius.sm,
    backgroundColor: '#2A1A18',
  },
  errorText: { color: theme.color.bad, fontSize: 12, lineHeight: 18 },

  pair: { flexDirection: 'row', gap: theme.space(3) },
  pairCol: { flex: 1 },
  pairImg: { width: '100%', aspectRatio: 3 / 4, borderRadius: theme.radius.md, resizeMode: 'cover' },
  pairCap: { ...theme.font.label, fontSize: 10, color: theme.color.textFaint, marginTop: theme.space(2) },

  deltas: { gap: theme.space(2), marginTop: theme.space(1) },
  deltaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  deltaName: { ...theme.font.body, fontSize: 13, color: theme.color.textDim },
  deltaVal: { ...theme.font.mono, fontSize: 14 },
  deltaNote: { ...theme.font.body, fontSize: 11, color: theme.color.textFaint },
});

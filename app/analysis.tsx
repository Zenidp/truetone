import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CATALOG, garmentById } from '../src/data/catalog';
import { verdictLabel } from '../src/logic/colorEngine';
import { useSession } from '../src/state/session';
import { CONCERN_LABEL, severityWord, UNDERTONE_COPY } from '../src/ui/labels';
import { deltaColor, signed, theme } from '../src/ui/theme';
import type { ConcernKey } from '../src/types';

/** How many garments a run will actually measure. Each one costs API units. */
const MAX_PICKS = 3;

export default function Analysis() {
  const router = useRouter();
  const { fileId } = useLocalSearchParams<{ fileId: string }>();
  const { baseline, predictions } = useSession();

  const [picked, setPicked] = useState<string[]>([]);

  // Default to the engine's best and worst guesses: the contrast is the point.
  const suggested = useMemo(() => {
    if (predictions.length < 2) return [];
    return [predictions[0].garmentId, predictions[predictions.length - 1].garmentId];
  }, [predictions]);

  const selection = picked.length > 0 ? picked : suggested;

  function toggle(id: string) {
    setPicked((prev) => {
      const base = prev.length > 0 ? prev : suggested;
      if (base.includes(id)) return base.filter((x) => x !== id);
      if (base.length >= MAX_PICKS) return [...base.slice(1), id];
      return [...base, id];
    });
  }

  if (!baseline) {
    return (
      <View style={s.empty}>
        <Text style={s.emptyText}>No analysis yet.</Text>
      </View>
    );
  }

  const concerns = (Object.keys(baseline.skin) as ConcernKey[])
    .filter((k) => baseline.skin[k] != null)
    .sort((a, b) => (baseline.skin[b] ?? 0) - (baseline.skin[a] ?? 0));

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={s.headRow}>
        <Image source={{ uri: baseline.photoUri }} style={s.thumb} />
        <View style={s.headText}>
          <Text style={s.eyebrow}>BASELINE — YOUCAM SKIN AI</Text>
          <Text style={s.title}>This is what your skin is doing today.</Text>
          <Text style={s.undertone}>{UNDERTONE_COPY[baseline.undertone]}</Text>
        </View>
      </View>

      <View style={s.card}>
        {concerns.map((k) => {
          const sev = baseline.skin[k] ?? 0;
          return (
            <View key={k} style={s.concernRow}>
              <Text style={s.concernName}>{CONCERN_LABEL[k]}</Text>
              <View style={s.barTrack}>
                <View style={[s.barFill, { width: `${Math.min(100, sev)}%` }]} />
              </View>
              <Text style={s.concernWord}>{severityWord(sev)}</Text>
            </View>
          );
        })}
      </View>

      <Text style={s.sectionTitle}>What that means for colour</Text>
      <Text style={s.sectionBody}>
        These are predictions, not results. Pick up to {MAX_PICKS} and the app will render each one on
        you and re-measure your skin to see whether it was right.
      </Text>

      <View style={s.grid}>
        {predictions.map((p) => {
          const g = garmentById(p.garmentId);
          if (!g) return null;
          const on = selection.includes(p.garmentId);
          return (
            <Pressable
              key={p.garmentId}
              onPress={() => toggle(p.garmentId)}
              style={[s.tile, on && s.tileOn]}
            >
              <View style={[s.swatch, { backgroundColor: g.hex }]} />
              <View style={s.tileText}>
                <Text style={s.tileName}>{g.name}</Text>
                <Text style={[s.tileVerdict, { color: deltaColor(p.score) }]}>
                  {verdictLabel(p.score)} · {signed(p.score)}
                </Text>
                {p.reasons[0] ? <Text style={s.tileReason}>{p.reasons[0]}</Text> : null}
              </View>
              <View style={[s.check, on && s.checkOn]}>
                {on ? <Text style={s.checkMark}>✓</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        style={({ pressed }) => [s.cta, pressed && { opacity: 0.7 }]}
        onPress={() =>
          router.push({
            pathname: '/tryon',
            params: { fileId, garments: selection.join(',') },
          })
        }
      >
        <Text style={s.ctaText}>
          Prove it on me · {selection.length} {selection.length === 1 ? 'garment' : 'garments'}
        </Text>
      </Pressable>

      <Text style={s.footnote}>
        Each garment costs one Apparel VTO render plus one Skin AI re-analysis.
      </Text>
      <View style={{ height: theme.space(10) }} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  content: { padding: theme.space(5) },
  empty: { flex: 1, backgroundColor: theme.color.bg, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: theme.color.textDim },

  headRow: { flexDirection: 'row', gap: theme.space(4), marginBottom: theme.space(6) },
  thumb: { width: 88, height: 112, borderRadius: theme.radius.md, resizeMode: 'cover' },
  headText: { flex: 1 },
  eyebrow: { ...theme.font.label, color: theme.color.textFaint, marginBottom: theme.space(2) },
  title: { ...theme.font.title, color: theme.color.text, marginBottom: theme.space(2) },
  undertone: { ...theme.font.body, fontSize: 13, color: theme.color.textDim },

  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.lg,
    padding: theme.space(4),
    gap: theme.space(3),
  },
  concernRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space(3) },
  concernName: { ...theme.font.body, fontSize: 13, color: theme.color.text, width: 120 },
  barTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.color.surfaceLift,
    overflow: 'hidden',
  },
  barFill: { height: 6, borderRadius: 3, backgroundColor: theme.color.accent },
  concernWord: { ...theme.font.mono, fontSize: 11, color: theme.color.textDim, width: 60, textAlign: 'right' },

  sectionTitle: {
    ...theme.font.title,
    color: theme.color.text,
    marginTop: theme.space(8),
    marginBottom: theme.space(2),
  },
  sectionBody: { ...theme.font.body, fontSize: 14, color: theme.color.textDim, marginBottom: theme.space(4) },

  grid: { gap: theme.space(2) },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space(3),
    padding: theme.space(3),
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
  },
  tileOn: { borderColor: theme.color.accent, backgroundColor: theme.color.surfaceLift },
  swatch: { width: 44, height: 44, borderRadius: theme.radius.sm },
  tileText: { flex: 1 },
  tileName: { ...theme.font.body, fontSize: 15, fontWeight: '600', color: theme.color.text },
  tileVerdict: { ...theme.font.mono, fontSize: 12, marginTop: 1 },
  tileReason: { ...theme.font.body, fontSize: 12, color: theme.color.textFaint, marginTop: theme.space(1) },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: theme.color.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: theme.color.accent, borderColor: theme.color.accent },
  checkMark: { color: '#14161A', fontSize: 13, fontWeight: '700' },

  cta: {
    marginTop: theme.space(7),
    backgroundColor: theme.color.accent,
    borderRadius: theme.radius.pill,
    paddingVertical: theme.space(4.5),
    alignItems: 'center',
  },
  ctaText: { color: '#14161A', fontSize: 16, fontWeight: '700' },
  footnote: {
    ...theme.font.body,
    fontSize: 12,
    color: theme.color.textFaint,
    textAlign: 'center',
    marginTop: theme.space(3),
  },
});

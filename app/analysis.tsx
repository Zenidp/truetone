import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { garmentById } from '../src/data/catalog';
import { verdictLabel } from '../src/logic/colorEngine';
import { useSession } from '../src/state/session';
import { CONCERN_LABEL, severityWord } from '../src/ui/labels';
import { deltaColor, signed, theme } from '../src/ui/theme';
import type { ConcernKey } from '../src/types';

/** How many garments a run will render. Each one costs API units. */
const MAX_PICKS = 3;

export default function Analysis() {
  const router = useRouter();
  const { clothFileId } = useLocalSearchParams<{ clothFileId: string }>();
  const { reading, predictions } = useSession();

  const [picked, setPicked] = useState<string[]>([]);

  // Default to the engine's best and worst calls — the contrast is the point.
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

  if (!reading) {
    return (
      <View style={s.empty}>
        <Text style={s.emptyText}>No reading yet.</Text>
      </View>
    );
  }

  const { colors, profile, skin } = reading;

  const swatches = [
    { label: 'SKIN', hex: colors.skin },
    { label: 'HAIR', hex: colors.hair, note: colors.hairName },
    { label: 'EYES', hex: colors.eye, note: colors.eyeName },
    { label: 'LIPS', hex: colors.lip ?? colors.skin },
  ];

  const axes = [
    { label: 'Undertone', value: profile.undertone },
    { label: 'Depth', value: profile.depth },
    { label: 'Contrast', value: profile.contrast },
    { label: 'Clarity', value: profile.clarity },
  ];

  const concerns = (Object.keys(skin) as ConcernKey[])
    .filter((k) => skin[k] != null)
    .sort((a, b) => (skin[b] ?? 0) - (skin[a] ?? 0));

  const overlayKeys = Object.keys(reading.overlays ?? {}).filter((k) => reading.overlays[k]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      {/* --- who you are, in colour --- */}
      <View style={s.headRow}>
        <Image source={{ uri: reading.photoUri }} style={s.thumb} />
        <View style={s.headText}>
          <Text style={s.eyebrow}>FACIAL COLOR TONES ANALYZER</Text>
          <Text style={s.season}>{profile.season}</Text>
          {reading.skinAge != null ? (
            <Text style={s.sub}>
              Skin age {reading.skinAge} · overall {Math.round(reading.overallHealth ?? 0)}/100
            </Text>
          ) : null}
        </View>
      </View>

      <View style={s.swatchRow}>
        {swatches.map((sw) => (
          <View key={sw.label} style={s.swatchCol}>
            <View style={[s.swatchChip, { backgroundColor: sw.hex }]} />
            <Text style={s.swatchLabel}>{sw.label}</Text>
            <Text style={s.swatchHex}>{sw.hex?.toUpperCase()}</Text>
            {sw.note ? <Text style={s.swatchNote}>{sw.note}</Text> : null}
          </View>
        ))}
      </View>

      <View style={s.axisRow}>
        {axes.map((a) => (
          <View key={a.label} style={s.axisCell}>
            <Text style={s.axisLabel}>{a.label.toUpperCase()}</Text>
            <Text style={s.axisValue}>{a.value}</Text>
          </View>
        ))}
      </View>

      <View style={s.card}>
        {profile.notes.map((n, i) => (
          <Text key={i} style={s.note}>
            {n}
          </Text>
        ))}
        <Text style={s.working}>
          Measured in CIELAB · skin L* {profile.metrics.skinLightness.toFixed(0)} · hair L*{' '}
          {profile.metrics.hairLightness.toFixed(0)} · separation{' '}
          {profile.metrics.contrastDelta.toFixed(0)}
        </Text>
      </View>

      {/* --- what your skin is doing today --- */}
      <Text style={s.sectionTitle}>Your skin today</Text>
      <Text style={s.sectionBody}>
        Read by YouCam Skin AI. These weight the palette — a complexion with marked redness gets
        different advice from a clear one.
      </Text>

      <View style={s.card}>
        {concerns.map((k) => {
          const sev = skin[k] ?? 0;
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

      {overlayKeys.length > 0 ? (
        <>
          <Text style={s.overlayHead}>Where it found them</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.overlayScroll}>
            {overlayKeys.map((k) => (
              <View key={k} style={s.overlayItem}>
                <Image source={{ uri: reading.overlays[k]! }} style={s.overlayImg} />
                <Text style={s.overlayLabel}>{CONCERN_LABEL[k as ConcernKey]}</Text>
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}

      {/* --- the palette --- */}
      <Text style={s.sectionTitle}>Your palette</Text>
      <Text style={s.sectionBody}>
        Ranked against your measured colouring. Pick up to {MAX_PICKS} and see them rendered on you.
      </Text>

      {reading.skinInfluence ? (
        <View style={s.influence}>
          <Text style={s.influenceText}>
            {reading.skinInfluence.movedCount === 0
              ? `Your skin reading barely changed this ranking — at most ${reading.skinInfluence.maxScoreShift} points, no garment moved position. That is what a clear complexion looks like: the palette comes down to your colouring, not your skin's condition.`
              : `Your skin reading moved ${reading.skinInfluence.movedCount} ${
                  reading.skinInfluence.movedCount === 1 ? 'garment' : 'garments'
                } in this ranking, by up to ${reading.skinInfluence.maxScoreShift} points.`}
          </Text>
        </View>
      ) : null}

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
              <View style={[s.tileSwatch, { backgroundColor: g.hex }]} />
              <View style={s.tileText}>
                <Text style={s.tileName}>{g.name}</Text>
                <Text style={[s.tileVerdict, { color: deltaColor(p.score) }]}>
                  {verdictLabel(p.score)} · {signed(p.score)} · ΔE {p.deltaE.toFixed(0)}
                  {p.rankShift !== 0
                    ? `  ${p.rankShift > 0 ? '▲' : '▼'}${Math.abs(p.rankShift)} on skin`
                    : ''}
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
            params: { clothFileId, garments: selection.join(','), skinHex: colors.skin },
          })
        }
      >
        <Text style={s.ctaText}>
          See it on me · {selection.length} {selection.length === 1 ? 'garment' : 'garments'}
        </Text>
      </Pressable>

      <View style={{ height: theme.space(10) }} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  content: { padding: theme.space(5) },
  empty: { flex: 1, backgroundColor: theme.color.bg, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: theme.color.textDim },

  headRow: { flexDirection: 'row', gap: theme.space(4), marginBottom: theme.space(5) },
  thumb: { width: 84, height: 108, borderRadius: theme.radius.md, resizeMode: 'cover' },
  headText: { flex: 1, justifyContent: 'center' },
  eyebrow: { ...theme.font.label, fontSize: 10, color: theme.color.textFaint, marginBottom: theme.space(2) },
  season: { ...theme.font.display, fontSize: 27, color: theme.color.text },
  sub: { ...theme.font.body, fontSize: 13, color: theme.color.textDim, marginTop: theme.space(1) },

  swatchRow: { flexDirection: 'row', gap: theme.space(2), marginBottom: theme.space(4) },
  swatchCol: { flex: 1, alignItems: 'center' },
  swatchChip: {
    width: '100%',
    height: 52,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.color.border,
  },
  swatchLabel: { ...theme.font.label, fontSize: 9, color: theme.color.textFaint, marginTop: theme.space(2) },
  swatchHex: { ...theme.font.mono, fontSize: 10, color: theme.color.textDim },
  swatchNote: { ...theme.font.body, fontSize: 10, color: theme.color.textFaint },

  axisRow: {
    flexDirection: 'row',
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.md,
    padding: theme.space(3),
    marginBottom: theme.space(4),
  },
  axisCell: { flex: 1, alignItems: 'center' },
  axisLabel: { ...theme.font.label, fontSize: 8, color: theme.color.textFaint },
  axisValue: { ...theme.font.body, fontSize: 14, fontWeight: '700', color: theme.color.text, marginTop: 2 },

  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.lg,
    padding: theme.space(4),
    gap: theme.space(3),
  },
  note: { ...theme.font.body, fontSize: 13, color: theme.color.textDim },
  working: { ...theme.font.mono, fontSize: 10, color: theme.color.textFaint },

  sectionTitle: {
    ...theme.font.title,
    color: theme.color.text,
    marginTop: theme.space(8),
    marginBottom: theme.space(2),
  },
  sectionBody: { ...theme.font.body, fontSize: 14, color: theme.color.textDim, marginBottom: theme.space(4) },

  concernRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space(3) },
  concernName: { ...theme.font.body, fontSize: 13, color: theme.color.text, width: 120 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: theme.color.surfaceLift, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: theme.color.accent },
  concernWord: { ...theme.font.mono, fontSize: 11, color: theme.color.textDim, width: 58, textAlign: 'right' },

  overlayHead: {
    ...theme.font.label,
    fontSize: 10,
    color: theme.color.textFaint,
    marginTop: theme.space(4),
    marginBottom: theme.space(2),
  },
  overlayScroll: { marginBottom: theme.space(2) },
  overlayItem: { marginRight: theme.space(3), width: 116 },
  overlayImg: {
    width: 116,
    height: 155,
    borderRadius: theme.radius.md,
    resizeMode: 'cover',
    backgroundColor: theme.color.surfaceLift,
  },
  overlayLabel: {
    ...theme.font.body,
    fontSize: 11,
    color: theme.color.textDim,
    marginTop: theme.space(2),
  },

  influence: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.md,
    padding: theme.space(4),
    marginBottom: theme.space(4),
    borderLeftWidth: 2,
    borderLeftColor: theme.color.accent,
  },
  influenceText: { ...theme.font.body, fontSize: 12, color: theme.color.textDim },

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
  tileSwatch: { width: 44, height: 44, borderRadius: theme.radius.sm },
  tileText: { flex: 1 },
  tileName: { ...theme.font.body, fontSize: 15, fontWeight: '600', color: theme.color.text },
  tileVerdict: { ...theme.font.mono, fontSize: 11, marginTop: 1 },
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
});

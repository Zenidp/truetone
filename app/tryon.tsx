import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { tryOnGarment } from '../src/api/client';
import { garmentById } from '../src/data/catalog';
import { verdictLabel } from '../src/logic/colorEngine';
import { useSession } from '../src/state/session';
import { deltaColor, signed, theme } from '../src/ui/theme';

export default function TryOn() {
  const { clothFileId, garments, skinHex } = useLocalSearchParams<{
    clothFileId: string;
    garments: string;
    skinHex: string;
  }>();
  const { reading, predictions, tryOns, addTryOn } = useSession();

  const [current, setCurrent] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const started = useRef(false);

  const ids = (garments ?? '').split(',').filter(Boolean);

  useEffect(() => {
    if (started.current || !clothFileId || !skinHex) return;
    started.current = true;

    (async () => {
      // Sequential on purpose: these are billed renders, and a failure partway
      // through should not leave more already in flight.
      for (const id of ids) {
        setCurrent(id);
        try {
          addTryOn(await tryOnGarment(clothFileId, id, skinHex));
        } catch (e) {
          setErrors((prev) => ({ ...prev, [id]: (e as Error).message }));
        }
      }
      setCurrent(null);
      setDone(true);
    })();
  }, [clothFileId, skinHex]);

  if (!reading) {
    return (
      <View style={s.empty}>
        <Text style={s.emptyText}>Start from a photo first.</Text>
      </View>
    );
  }

  const best = [...tryOns].sort((a, b) => {
    const pa = predictions.find((p) => p.garmentId === a.garmentId)?.score ?? 0;
    const pb = predictions.find((p) => p.garmentId === b.garmentId)?.score ?? 0;
    return pb - pa;
  })[0];

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      {done && best ? (
        <View style={s.verdict}>
          <Text style={s.eyebrow}>YOUR PICK</Text>
          <Text style={s.verdictTitle}>{garmentById(best.garmentId)?.name}</Text>
          <Text style={s.verdictBody}>
            Rendered on you by Apparel VTO, then measured off the render itself — its fabric sits{' '}
            {best.measured.deltaE} ΔE from your skin tone at {best.measured.contrast}:1 contrast.
            That separation is what keeps a colour framing your face instead of blending into it.
          </Text>
        </View>
      ) : null}

      {ids.map((id) => {
        const g = garmentById(id);
        if (!g) return null;

        const t = tryOns.find((x) => x.garmentId === id);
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
                  <Text style={[s.verdictLine, { color: deltaColor(p.score) }]}>
                    {verdictLabel(p.score)} · {signed(p.score)}
                  </Text>
                ) : null}
              </View>
            </View>

            {isCurrent ? (
              <View style={s.busy}>
                <ActivityIndicator color={theme.color.accent} />
                <Text style={s.busyText}>Rendering with Apparel VTO…</Text>
              </View>
            ) : null}

            {err ? (
              <View style={s.error}>
                <Text style={s.errorText}>{err}</Text>
              </View>
            ) : null}

            {t ? (
              <>
                <View style={s.pair}>
                  <View style={s.pairCol}>
                    <Image source={{ uri: reading.photoUri }} style={s.pairImg} />
                    <Text style={s.pairCap}>BEFORE</Text>
                  </View>
                  <View style={s.pairCol}>
                    <Image source={{ uri: t.imageUrl }} style={s.pairImg} />
                    <Text style={s.pairCap}>WEARING {g.name.toUpperCase()}</Text>
                  </View>
                </View>

                <Text style={s.measuredHead}>Measured off this render</Text>
                <View style={s.metrics}>
                  <Metric label="ΔE from skin" value={String(t.measured.deltaE)} />
                  <Metric label="Contrast" value={`${t.measured.contrast}:1`} />
                  <Metric label="Lightness step" value={String(t.measured.lightnessStep)} />
                </View>

                <View style={s.fabricRow}>
                  <View style={[s.fabricChip, { backgroundColor: t.measured.fabricHex }]} />
                  <Text style={s.fabricText}>
                    Fabric renders as {t.measured.fabricHex.toUpperCase()} on your body — drifted{' '}
                    {t.measured.renderDrift} ΔE from the {t.measured.swatchHex.toUpperCase()} swatch
                    under your lighting.
                  </Text>
                </View>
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

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.metric}>
      <Text style={s.metricValue}>{value}</Text>
      <Text style={s.metricLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  content: { padding: theme.space(5), gap: theme.space(4) },
  empty: { flex: 1, backgroundColor: theme.color.bg, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: theme.color.textDim },

  eyebrow: { ...theme.font.label, fontSize: 10, color: theme.color.textFaint, marginBottom: theme.space(2) },
  verdict: {
    backgroundColor: theme.color.surfaceLift,
    borderRadius: theme.radius.lg,
    padding: theme.space(5),
    borderWidth: 1,
    borderColor: theme.color.border,
  },
  verdictTitle: { ...theme.font.display, fontSize: 25, color: theme.color.text, marginBottom: theme.space(2) },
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
  verdictLine: { ...theme.font.mono, fontSize: 11, marginTop: 2 },

  busy: { flexDirection: 'row', alignItems: 'center', gap: theme.space(3), paddingVertical: theme.space(3) },
  busyText: { ...theme.font.body, fontSize: 13, color: theme.color.textDim, flex: 1 },

  error: { padding: theme.space(3), borderRadius: theme.radius.sm, backgroundColor: '#2A1A18' },
  errorText: { color: theme.color.bad, fontSize: 12, lineHeight: 18 },

  pair: { flexDirection: 'row', gap: theme.space(3) },
  pairCol: { flex: 1 },
  pairImg: { width: '100%', aspectRatio: 3 / 4, borderRadius: theme.radius.md, resizeMode: 'cover' },
  pairCap: { ...theme.font.label, fontSize: 9, color: theme.color.textFaint, marginTop: theme.space(2) },

  measuredHead: { ...theme.font.label, fontSize: 10, color: theme.color.textFaint, marginTop: theme.space(1) },
  metrics: { flexDirection: 'row', gap: theme.space(2) },
  metric: {
    flex: 1,
    backgroundColor: theme.color.surfaceLift,
    borderRadius: theme.radius.sm,
    paddingVertical: theme.space(3),
    alignItems: 'center',
  },
  metricValue: { ...theme.font.title, fontSize: 19, color: theme.color.text },
  metricLabel: { ...theme.font.label, fontSize: 8, color: theme.color.textFaint, marginTop: 2 },

  fabricRow: { flexDirection: 'row', gap: theme.space(3), alignItems: 'center' },
  fabricChip: { width: 32, height: 32, borderRadius: theme.radius.sm, borderWidth: 1, borderColor: theme.color.border },
  fabricText: { ...theme.font.body, fontSize: 11, color: theme.color.textFaint, flex: 1 },
});

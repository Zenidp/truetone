import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { analyzePhoto } from '../src/api/client';
import { useSession } from '../src/state/session';
import { theme } from '../src/ui/theme';

/**
 * Produces the two images the server needs.
 *
 * Apparel VTO wants the whole frame — it rejects a face crop outright, since it
 * needs shoulders to find. Skin AI and the tone analyser want the opposite: a
 * face spanning more than 60% of the width, which an ordinary arm's-length
 * selfie never does.
 *
 * Both are made here rather than server-side so the platform's own image
 * pipeline does the work — natively on the phone, via canvas on the web.
 */
async function prepare(uri: string) {
  const full = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1080 } }], {
    compress: 0.9,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });

  // Keep the centre 55% of the width, biased upward to where a face sits in a
  // portrait, then bring it back up past the 1080 short side the HD concern
  // set requires.
  const { width, height } = full;
  const cropW = Math.round(width * 0.55);
  const cropH = Math.round(height * 0.55);
  const originX = Math.round((width - cropW) / 2);
  const originY = Math.round(height * 0.08);

  const face = await ImageManipulator.manipulateAsync(
    full.uri,
    [
      {
        crop: {
          originX,
          originY,
          width: cropW,
          height: Math.min(cropH, height - originY),
        },
      },
      { resize: { width: 1080 } },
    ],
    { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG, base64: true }
  );

  return { uri: full.uri, base64: full.base64!, faceBase64: face.base64! };
}

const STEPS = [
  {
    n: '01',
    title: 'Your colours get measured',
    body: 'YouCam reads the actual hex values of your skin, hair and eyes — the three things a colour analyst judges by eye.',
  },
  {
    n: '02',
    title: 'Your skin gets read',
    body: 'YouCam Skin AI scores redness, under-eye shadow, radiance and texture, so the advice fits the skin you have today.',
  },
  {
    n: '03',
    title: 'Your palette gets proven',
    body: 'The maths runs in CIELAB, not by eye — then each garment is rendered on your body so you can see it, not just read it.',
  },
];

export default function Capture() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { setReading, setPredictions, reset } = useSession();

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  async function run(pick: () => Promise<ImagePicker.ImagePickerResult>) {
    setError(null);
    const res = await pick();
    if (res.canceled || !res.assets?.[0]) return;

    reset();
    setPreview(res.assets[0].uri);

    try {
      setBusy('Preparing your photo');
      const { uri, base64, faceBase64 } = await prepare(res.assets[0].uri);

      setBusy('Measuring your colouring and reading your skin');
      const result = await analyzePhoto(base64, faceBase64);

      setReading({
        photoUri: uri,
        colors: result.colors,
        profile: result.profile,
        skin: result.skin,
        overlays: result.overlays,
        skinAge: result.skinAge,
        overallHealth: result.overallHealth,
        provenance: result.provenance,
        faceQuality: result.faceQuality,
        skinInfluence: result.skinInfluence,
      });
      setPredictions(result.predictions);
      router.push({ pathname: '/analysis', params: { clothFileId: result.clothFileId } });
    } catch (e) {
      setError((e as Error).message);
      setPreview(null);
    } finally {
      setBusy(null);
    }
  }

  const takePhoto = () =>
    run(async () => {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) throw new Error('Camera permission is needed to take the photo.');
      return ImagePicker.launchCameraAsync({ quality: 1, cameraType: ImagePicker.CameraType.front });
    });

  const pickPhoto = () =>
    run(() => ImagePicker.launchImageLibraryAsync({ quality: 1, mediaTypes: ['images'] }));

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={[
        s.content,
        { paddingTop: insets.top + theme.space(8), paddingBottom: insets.bottom + theme.space(8) },
      ]}
    >
      <Text style={s.eyebrow}>POWERED BY YOUCAM API</Text>
      <Text style={s.display}>
        Your colours,{'\n'}measured — not{'\n'}<Text style={s.displayAccent}>guessed.</Text>
      </Text>
      <Text style={s.lede}>
        A stylist charges $80–$300 to tell you which colours suit you, and it comes down to their
        eye. This measures your skin, hair and eyes — then shows you wearing the answer.
      </Text>

      {/* The specifics do the persuading, so they sit above the fold. */}
      <View style={s.proof}>
        <View style={s.proofItem}>
          <Text style={s.proofValue}>8s</Text>
          <Text style={s.proofLabel}>not 3 weeks{'\n'}of waiting</Text>
        </View>
        <View style={s.proofDivider} />
        <View style={s.proofItem}>
          <Text style={s.proofValue}>Free</Text>
          <Text style={s.proofLabel}>not $80{'\n'}to $300</Text>
        </View>
        <View style={s.proofDivider} />
        <View style={s.proofItem}>
          <Text style={s.proofValue}>Measured</Text>
          <Text style={s.proofLabel}>not one{'\n'}person's eye</Text>
        </View>
      </View>

      {preview && !busy ? <Image source={{ uri: preview }} style={s.preview} /> : null}

      {busy ? (
        <View style={s.busy}>
          <ActivityIndicator color={theme.color.accent} />
          <Text style={s.busyText}>{busy}…</Text>
        </View>
      ) : (
        <View style={s.actions}>
          <Pressable style={({ pressed }) => [s.primary, pressed && s.pressed]} onPress={takePhoto}>
            <Text style={s.primaryText}>Analyse my colours — free</Text>
          </Pressable>
          <Pressable style={({ pressed }) => [s.secondary, pressed && s.pressed]} onPress={pickPhoto}>
            <Text style={s.secondaryText}>Use a photo I already have</Text>
          </Pressable>
          <Text style={s.trust}>
            No sign-up. Your photo is analysed and never stored by this app.
          </Text>
        </View>
      )}

      <Text style={s.hint}>Frame yourself from the chest up, facing even light. Plain background works best.</Text>

      {error ? (
        <View style={s.error}>
          <Text style={s.errorTitle}>That didn't work</Text>
          <Text style={s.errorBody}>{error}</Text>
        </View>
      ) : null}

      <View style={s.steps}>
        {STEPS.map((st) => (
          <View key={st.n} style={s.step}>
            <Text style={s.stepN}>{st.n}</Text>
            <View style={s.stepText}>
              <Text style={s.stepTitle}>{st.title}</Text>
              <Text style={s.stepBody}>{st.body}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={s.credit}>
        <Text style={s.creditText}>
          Built on YouCam API by Perfect Corp — the Facial Color Tones Analyzer, Skin AI and
          generative Apparel Virtual Try-On used by beauty and fashion retailers worldwide.
        </Text>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  content: { paddingHorizontal: theme.space(6) },

  eyebrow: { ...theme.font.label, color: theme.color.textFaint, marginBottom: theme.space(4) },
  display: { ...theme.font.display, fontSize: 38, lineHeight: 44, color: theme.color.text },
  displayAccent: { color: theme.color.good },
  lede: {
    ...theme.font.body,
    color: theme.color.textDim,
    marginTop: theme.space(4),
    marginBottom: theme.space(5),
  },

  proof: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.md,
    paddingVertical: theme.space(4),
    marginBottom: theme.space(6),
  },
  proofItem: { flex: 1, alignItems: 'center', paddingHorizontal: theme.space(1) },
  proofValue: { ...theme.font.title, fontSize: 19, color: theme.color.good },
  proofLabel: {
    ...theme.font.body,
    fontSize: 11,
    lineHeight: 15,
    color: theme.color.textFaint,
    textAlign: 'center',
    marginTop: theme.space(1),
  },
  proofDivider: { width: 1, height: 34, backgroundColor: theme.color.border },

  trust: {
    ...theme.font.body,
    fontSize: 12,
    color: theme.color.textFaint,
    textAlign: 'center',
    marginTop: theme.space(2),
  },

  preview: {
    width: '100%',
    height: 220,
    borderRadius: theme.radius.lg,
    marginBottom: theme.space(5),
    resizeMode: 'cover',
  },

  actions: { gap: theme.space(3) },
  primary: {
    backgroundColor: theme.color.accent,
    borderRadius: theme.radius.pill,
    paddingVertical: theme.space(4.5),
    alignItems: 'center',
  },
  primaryText: { color: '#14161A', fontSize: 16, fontWeight: '700' },
  secondary: {
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: theme.radius.pill,
    paddingVertical: theme.space(4.5),
    alignItems: 'center',
  },
  secondaryText: { color: theme.color.text, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },

  busy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space(3),
    paddingVertical: theme.space(6),
  },
  busyText: { ...theme.font.body, color: theme.color.textDim },

  hint: {
    ...theme.font.body,
    fontSize: 13,
    color: theme.color.textFaint,
    marginTop: theme.space(4),
    textAlign: 'center',
  },

  error: {
    marginTop: theme.space(5),
    padding: theme.space(4),
    borderRadius: theme.radius.md,
    backgroundColor: '#2A1A18',
    borderWidth: 1,
    borderColor: '#4A2A25',
  },
  errorTitle: { color: theme.color.bad, fontWeight: '700', marginBottom: theme.space(1) },
  errorBody: { color: theme.color.textDim, fontSize: 13, lineHeight: 19 },

  credit: {
    marginTop: theme.space(9),
    paddingTop: theme.space(5),
    borderTopWidth: 1,
    borderTopColor: theme.color.border,
  },
  creditText: {
    ...theme.font.body,
    fontSize: 11,
    lineHeight: 17,
    color: theme.color.textFaint,
    textAlign: 'center',
  },

  steps: { marginTop: theme.space(10), gap: theme.space(6) },
  step: { flexDirection: 'row', gap: theme.space(4) },
  stepN: { ...theme.font.mono, color: theme.color.textFaint, width: 26, paddingTop: 2 },
  stepText: { flex: 1 },
  stepTitle: { ...theme.font.title, fontSize: 17, color: theme.color.text, marginBottom: theme.space(1) },
  stepBody: { ...theme.font.body, fontSize: 14, color: theme.color.textDim },
});

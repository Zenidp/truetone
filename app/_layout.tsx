import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider } from '../src/state/session';
import { theme } from '../src/ui/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: theme.color.bg },
            headerTintColor: theme.color.text,
            headerTitleStyle: { fontWeight: '700' },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: theme.color.bg },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="analysis" options={{ title: 'Your skin today' }} />
          <Stack.Screen name="tryon" options={{ title: 'Measured on you' }} />
        </Stack>
      </SessionProvider>
    </SafeAreaProvider>
  );
}

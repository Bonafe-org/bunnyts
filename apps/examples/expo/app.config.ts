import type { ExpoConfig } from "expo/config"

// Plain HTTP is for the emulator test against a server on this machine. A real app's
// API is HTTPS, and Android then needs no exception.
const cleartext = process.env.BUNNY_ALLOW_HTTP === "1"

const config: ExpoConfig = {
  name: "BunnyTS Expo",
  slug: "bunnyts-expo",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  ios: { bundleIdentifier: "org.bonafe.bunnyts.expo", supportsTablet: true },
  android: { package: "org.bonafe.bunnyts.expo" },
  plugins: [
    "expo-secure-store",
    ...(cleartext
      ? [
          ["expo-build-properties", { android: { usesCleartextTraffic: true } }] as [
            string,
            unknown,
          ],
        ]
      : []),
  ],
}

export default config

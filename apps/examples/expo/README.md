# Expo example

An Expo SDK 58 app that calls [`../expo-api`](../expo-api) with the typed BunnyTS client.

- Tokens are kept in `expo-secure-store` (the Keychain or Keystore), never in AsyncStorage.
- An expired access token is renewed once, and the refused requests are sent again.
- The profile is loaded with TanStack Query, and its request is cancelled when the screen goes away.
- The screens use [HeroUI Native](https://heroui.com/docs/native/getting-started/quick-start) components, styled by Uniwind and Tailwind CSS v4.
- `src/session.ts` and `src/selftest.ts` have nothing specific to a platform. `src/platform.ts` is the Expo part.

Its self-test passes on an Android emulator and on an iOS simulator. No physical phone has run it. See the [Expo guide](https://bunnyts.bonafe.org/docs/expo) for what is tested.

## Run it

This folder is outside the repository's workspaces, as an app of your own would be. `@bunnyts/client` isn't on npm yet, so build it into `vendor/` first:

```bash
bun run build:client                                    # in the repository root
cd packages/client/dist-npm && bun pm pack --destination ../../../apps/examples/expo/vendor
cd ../../../apps/examples/expo
mv vendor/bunnyts-client-*.tgz vendor/bunnyts-client.tgz
bun install
```

Start the API, then the app with the API's address as your device reaches it:

```bash
bun run --cwd ../expo-api dev
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000 BUNNY_ALLOW_HTTP=1 bunx expo run:android
```

`10.0.2.2` is the Android emulator's name for your machine. `BUNNY_ALLOW_HTTP=1` lets the Android build use plain HTTP, for local development only.

Sign in as `ada@example.com` with the password in [`../expo-api/src/app.ts`](../expo-api/src/app.ts).

## The client

`src/api/client.js` and `client.d.ts` are generated from the API:

```bash
bun run --cwd ../expo-api client
```

## The gate

```bash
bun run test:expo            # in the repository root
bun run test:expo --android
```

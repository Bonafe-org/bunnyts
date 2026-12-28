import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { Button, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import { API_URL, secureStorage, streamingFetch } from "./src/platform"
import { type SelfTestResult, runSelfTest } from "./src/selftest"
import { type Session, createSession } from "./src/session"

const queryClient = new QueryClient()
const SELF_TEST = process.env.EXPO_PUBLIC_SELFTEST === "1"

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <View style={styles.screen}>{SELF_TEST ? <SelfTest /> : <Account />}</View>
    </QueryClientProvider>
  )
}

function Account() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const session = useMemo(
    () =>
      createSession({
        baseUrl: API_URL,
        storage: secureStorage,
        fetch: streamingFetch,
        onSignedOut: () => setSignedIn(false),
      }),
    [],
  )
  useEffect(() => {
    void session.restore().then(setSignedIn)
  }, [session])

  if (signedIn === null) return <Text>Loading</Text>
  return signedIn ? (
    <Profile session={session} onSignOut={() => setSignedIn(false)} />
  ) : (
    <SignIn session={session} onSignIn={() => setSignedIn(true)} />
  )
}

function SignIn({ session, onSignIn }: { session: Session; onSignIn: () => void }) {
  const [email, setEmail] = useState("ada@example.com")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const submit = async () => {
    try {
      await session.signIn(email, password)
      onSignIn()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not sign in")
    }
  }
  return (
    <View style={styles.form}>
      <Text style={styles.title}>Sign in</Text>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        placeholder="Password"
      />
      {error !== "" && <Text style={styles.error}>{error}</Text>}
      <Button title="Sign in" onPress={() => void submit()} />
    </View>
  )
}

function Profile({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const queries = useQueryClient()
  // The signal cancels the request when the screen goes away.
  const me = useQuery({
    queryKey: ["me"],
    queryFn: ({ signal }) => session.api.me({ signal }),
  })
  const signOut = async () => {
    await session.signOut()
    // Another user must not see this one's cached data.
    queries.clear()
    onSignOut()
  }
  return (
    <View style={styles.form}>
      <Text style={styles.title}>
        {me.data
          ? `Hello, ${me.data.name}`
          : me.isError
            ? "Could not load your profile"
            : "Loading"}
      </Text>
      {me.data && <Text>{me.data.email}</Text>}
      <Button title="Sign out" onPress={() => void signOut()} />
    </View>
  )
}

function SelfTest() {
  const [results, setResults] = useState<SelfTestResult[] | null>(null)
  const [reported, setReported] = useState("")
  useEffect(() => {
    void (async () => {
      const found = await runSelfTest({
        baseUrl: API_URL,
        storage: secureStorage,
        fetch: streamingFetch,
        // `expo/fetch` sends a part that has `bytes()`, as a `File` from `expo-file-system`
        // does. It refuses React Native's `{ uri, name, type }` parts.
        file: (name, text) => ({
          name,
          type: "text/plain",
          bytes: async () => new TextEncoder().encode(text),
        }),
        email: "ada@example.com",
        password: process.env.EXPO_PUBLIC_SELFTEST_PASSWORD ?? "",
      })
      setResults(found)
      try {
        const res = await fetch(`${API_URL}/selftest/report`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            platform: `${Platform.OS} ${String(Platform.Version)}`,
            results: found,
          }),
        })
        setReported(`reported (${res.status})`)
      } catch (failure) {
        setReported(`could not report: ${String(failure)}`)
      }
    })()
  }, [])
  return (
    <ScrollView>
      <Text style={styles.title}>Self-test on {Platform.OS}</Text>
      {results === null && <Text>Running</Text>}
      {results?.map((result) => (
        <Text key={result.name} style={result.ok ? undefined : styles.error}>
          {result.ok ? "ok" : "FAIL"} {result.name}: {result.detail}
        </Text>
      ))}
      <Text>{reported}</Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff", paddingTop: 64, paddingHorizontal: 24 },
  form: { gap: 12 },
  title: { fontSize: 22, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: "#999", borderRadius: 6, padding: 10 },
  error: { color: "#b00020" },
})

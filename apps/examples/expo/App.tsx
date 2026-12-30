import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query"
import "./global.css"
import { Button } from "heroui-native/button"
import { Card } from "heroui-native/card"
import { FieldError } from "heroui-native/field-error"
import { Input } from "heroui-native/input"
import { Label } from "heroui-native/label"
import { HeroUINativeProvider } from "heroui-native/provider"
import { TextField } from "heroui-native/text-field"
import { useEffect, useMemo, useState } from "react"
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { API_URL, secureStorage, streamingFetch } from "./src/platform"
import { type SelfTestResult, runSelfTest } from "./src/selftest"
import { type Session, createSession } from "./src/session"

const queryClient = new QueryClient()
const SELF_TEST = process.env.EXPO_PUBLIC_SELFTEST === "1"

export default function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <HeroUINativeProvider>
        <QueryClientProvider client={queryClient}>
          <View style={styles.screen}>{SELF_TEST ? <SelfTest /> : <Account />}</View>
        </QueryClientProvider>
      </HeroUINativeProvider>
    </GestureHandlerRootView>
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
    <Card>
      <Card.Header>
        <Card.Title>Sign in</Card.Title>
      </Card.Header>
      <Card.Body className="gap-3">
        <TextField>
          <Label>Email</Label>
          <Input
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </TextField>
        <TextField isInvalid={error !== ""}>
          <Label>Password</Label>
          <Input value={password} onChangeText={setPassword} secureTextEntry />
          <FieldError>{error}</FieldError>
        </TextField>
      </Card.Body>
      <Card.Footer>
        <Button onPress={() => void submit()}>Sign in</Button>
      </Card.Footer>
    </Card>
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
    <Card>
      <Card.Body>
        <Card.Title>
          {me.data
            ? `Hello, ${me.data.name}`
            : me.isError
              ? "Could not load your profile"
              : "Loading"}
        </Card.Title>
        {me.data && <Card.Description>{me.data.email}</Card.Description>}
      </Card.Body>
      <Card.Footer>
        <Button variant="secondary" onPress={() => void signOut()}>
          Sign out
        </Button>
      </Card.Footer>
    </Card>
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
      <Card>
        <Card.Body>
          <Card.Title>Self-test on {Platform.OS}</Card.Title>
        </Card.Body>
      </Card>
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
  root: { flex: 1 },
  screen: { flex: 1, backgroundColor: "#fff", paddingTop: 64, paddingHorizontal: 24 },
  error: { color: "#b00020" },
})

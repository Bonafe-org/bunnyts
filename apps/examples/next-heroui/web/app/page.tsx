import { Card } from "@heroui/react"
import { LoginForm } from "./login-form.tsx"

export default function LoginPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <Card>
        <Card.Content>
          <LoginForm />
        </Card.Content>
      </Card>
    </>
  )
}

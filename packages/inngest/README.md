# @bunnyts/inngest

Serve durable [Inngest](https://inngest.com) functions and background workflows on BunnyTS.

## Install

```bash
bunny add inngest
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { inngest } from "@bunnyts/inngest"
import { Inngest } from "inngest"

const client = new Inngest({ id: "my-app" })

const sendWelcome = client.createFunction(
  { id: "send-welcome", triggers: [{ event: "app/user.created" }] },
  async ({ event, step }) => {
    await step.sleep("wait-a-bit", "5m")
    return { sentTo: event.data.email }
  },
)

export default new Bunny().use(inngest({ client, functions: [sendWelcome] }))
```

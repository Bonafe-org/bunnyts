/**
 * A stand-in chat model, so the example runs with no API key and costs nothing.
 *
 * It follows a fixed script: look the order up, refund it when asked to, then answer from
 * what the tools returned. Replace it with a real model from `initChatModel()`.
 */

import { BaseChatModel } from "@langchain/core/language_models/chat_models"
import { AIMessage, type BaseMessage } from "@langchain/core/messages"
import type { ChatResult } from "@langchain/core/outputs"

const text = (message: BaseMessage | undefined): string =>
  typeof message?.content === "string" ? message.content : JSON.stringify(message?.content ?? "")

export class ScriptedModel extends BaseChatModel {
  _llmType(): string {
    return "scripted"
  }

  override bindTools(): this {
    return this
  }

  async _generate(messages: BaseMessage[]): Promise<ChatResult> {
    const last = messages.at(-1)
    const question = text(messages.findLast((message) => message.getType() === "human"))
    const order = /\bA-\d+\b/.exec(question)?.[0] ?? "A-1001"
    const called = (name: string) =>
      messages.some((message) => message.getType() === "tool" && message.name === name)

    let message: AIMessage
    if (!called("orders_get")) {
      message = new AIMessage({
        content: "",
        tool_calls: [{ id: "call-1", name: "orders_get", args: { params: { id: order } } }],
      })
    } else if (/refund/i.test(question) && !called("refund_order")) {
      message = new AIMessage({
        content: "",
        tool_calls: [{ id: "call-2", name: "refund_order", args: { order } }],
      })
    } else {
      message = new AIMessage(`Here is what I found: ${text(last)}`)
    }
    // A real provider reports this. The budget below is charged from it.
    const input = messages.reduce((total, each) => total + Math.ceil(text(each).length / 4), 0)
    const output = Math.max(1, Math.ceil(text(message).length / 4))
    Object.assign(message, {
      usage_metadata: { input_tokens: input, output_tokens: output, total_tokens: input + output },
    })
    return { generations: [{ message, text: text(message) }] }
  }
}

"use client"

import { useCallback, useEffect, useState } from "react"
import { useChatSocket, type ChatSocketMessage } from "@/hooks/use-chat-socket"

export interface FlowHandoff {
  conversationId: string
  flowName: string
  variables: Record<string, string>
  at: Date
  /** True for AI auto-reply's handoff, which offers Resume AI. */
  ai: boolean
  /** The AI's summary for the team; null for a flow or when it wrote none. */
  summary: string | null
}

// Session-scoped store shared by the chat sidebar and the open thread, so a
// handoff received while looking at another page still badges the list.
const handoffs = new Map<string, FlowHandoff>()
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((cb) => cb())
}

/**
 * The server's handoff time when the event carries one (AI handoffs do), so it
 * compares with the conversation's aiHandoffAt on one clock; else now.
 */
export function handoffTime(at: string | undefined): Date {
  const t = at ? new Date(at) : null
  return t && Number.isFinite(t.getTime()) ? t : new Date()
}

export function useFlowHandoffs(accountId: string | null) {
  const [, setVersion] = useState(0)

  useEffect(() => {
    const listener = () => setVersion((v) => v + 1)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  const handleSocketMessage = useCallback((msg: ChatSocketMessage) => {
    if (msg.type !== "flow_handoff") return
    const conversationId = msg.conversation?.id || msg.conversationId
    if (!conversationId) return
    handoffs.set(conversationId, {
      conversationId,
      flowName: msg.flowName || "chatbot",
      variables: msg.variables || {},
      at: handoffTime(msg.at),
      ai: msg.source === "ai_auto_reply",
      summary: typeof msg.summary === "string" && msg.summary.trim() ? msg.summary.trim() : null,
    })
    notify()
  }, [])

  useChatSocket(accountId, handleSocketMessage)

  const dismiss = useCallback((conversationId: string) => {
    if (handoffs.delete(conversationId)) notify()
  }, [])

  return {
    handoffFor: (conversationId: string) => handoffs.get(conversationId),
    hasHandoff: (conversationId: string) => handoffs.has(conversationId),
    dismiss,
  }
}

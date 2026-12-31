"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { ChatSidebar } from "@/components/chat-sidebar"
import { TwoPane } from "@/components/two-pane"

/** The inbox: the chats, and the open one beside them. */
export default function ChatLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPane list={<ChatSidebar />} open={usePathname() !== "/dashboard/chat"}>
      {children}
    </TwoPane>
  )
}

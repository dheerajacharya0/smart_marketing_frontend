// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

const touch = vi.hoisted(() => ({ on: false }))
vi.mock("@/hooks/use-looking", () => ({ isTouchDevice: () => touch.on }))
import { EMOJI_GROUPS, FLAG_CODES } from "@/lib/emoji-data"
import { addRecentEmoji, readRecentEmoji } from "@/lib/recent-emoji"
import EmojiGrid from "./emoji-grid"

beforeEach(() => {
  window.localStorage.clear()
  touch.on = false
})
afterEach(cleanup)

const chars = () => [...document.querySelectorAll("button")].map((b) => b.textContent)
const search = (text: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value: text } })

it("has every emoji once, each with words to find it by", () => {
  const all = EMOJI_GROUPS.flatMap(([, list]) => list.split(","))
  const seen = all.map((e) => e.slice(0, e.indexOf(" ")))
  expect(seen.length).toBeGreaterThan(1300)
  expect(new Set(seen).size).toBe(seen.length)
  expect(all.filter((e) => !/^\S+ [a-z0-9]/.test(e))).toEqual([])
  expect(FLAG_CODES.split(" ")).toContain("IN")
})

it.each([
  ["thanks", "🙏"],
  ["INDIA ", "🇮🇳"],
  ["car", "🚗"],
  ["party", "🥳"],
  ["🔥", "🔥"],
  ["blue heart", "💙"],
])("finds %s", (text, emoji) => {
  render(<EmojiGrid onPick={() => {}} />)
  search(text)
  expect(chars().slice(0, 12)).toContain(emoji)
})

it("says when there is none, and comes back", () => {
  render(<EmojiGrid onPick={() => {}} />)
  search("zzqx")
  expect(screen.getByText("No emoji for “zzqx”.")).toBeTruthy()
  search("  ")
  expect(chars().length).toBeGreaterThan(1500)
})

it("keeps the last ones picked, and the row still while picking", () => {
  const onPick = vi.fn()
  const { unmount } = render(<EmojiGrid onPick={onPick} />)
  search("fire")
  fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent === "🔥")!)
  expect(onPick).toHaveBeenCalledWith("🔥")
  search("")
  expect(screen.queryByText("Recent")).toBeNull()
  unmount()
  render(<EmojiGrid onPick={onPick} />)
  expect(screen.getByText("Recent")).toBeTruthy()
  for (let i = 0; i < 20; i++) addRecentEmoji(`e${i}`)
  addRecentEmoji("e19")
  expect(readRecentEmoji()).toHaveLength(16)
  window.localStorage.setItem("chat-recent-emoji", '{"a":1}')
  expect(readRecentEmoji()).toEqual([])
})

it("opens a phone's keyboard only when the search is tapped", () => {
  touch.on = true
  render(<EmojiGrid onPick={() => {}} />)
  expect(document.activeElement).toBe(document.body)
  cleanup()
  touch.on = false
  render(<EmojiGrid onPick={() => {}} />)
  expect(document.activeElement).toBe(screen.getByRole("searchbox"))
})

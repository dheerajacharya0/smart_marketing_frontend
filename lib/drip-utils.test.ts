import { expect, it } from "vitest"
import { tidyExit } from "./drip-utils"

it("writes a stop condition the way contacts hold their labels", () => {
  expect(tidyExit({ type: "tag_added", tag: " VIP " })).toEqual({ type: "tag_added", tag: "vip" })
  expect(tidyExit({ type: "tag_removed", tag: "Hot Lead" })).toEqual({ type: "tag_removed", tag: "hot lead" })
  expect(tidyExit({ type: "button_click", buttonId: "Not now " })).toEqual({ type: "button_click", buttonId: "Not now" })
  expect(tidyExit({ type: "button_click" })).toEqual({ type: "button_click" })
  expect(tidyExit({ type: "reply" })).toEqual({ type: "reply" })
})

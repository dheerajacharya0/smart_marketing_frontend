import { describe, expect, it } from "vitest"

import type { WhatsappCall } from "@/services/api"
import { ringingLoader } from "./calls"

const call = (id: string, status: string) => ({ id, status, direction: "inbound" }) as WhatsappCall

describe("ringingLoader", () => {
  it("keeps what happened while the calls were loading", async () => {
    const ringing = ringingLoader()
    let answer: (calls: WhatsappCall[]) => void = () => {}
    const loaded = ringing.load(new Promise((done) => (answer = done)))
    ringing.note(call("new", "ringing"))
    ringing.note(call("ended", "missed"))
    answer([call("ended", "ringing"), call("other", "ringing")])
    expect((await loaded).map((c) => c.id)).toEqual(["new", "other"])
    // Only what came during that load.
    expect(await ringing.load(Promise.resolve([]))).toEqual([])
  })
})

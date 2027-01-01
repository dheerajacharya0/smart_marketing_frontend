import { describe, expect, it } from "vitest"
import { ApiError } from "@/services/api"
import { isGone } from "./errors"

const err = (status: number, message: string) => Object.assign(Object.create(ApiError.prototype) as ApiError, { status, message })

describe("isGone", () => {
  it("is true for what was deleted, and for an address that holds no id", () => {
    expect(isGone(err(404, "Flow not found"))).toBe(true)
    expect(isGone(err(400, "id must be a UUID"))).toBe(true)
  })
  it("is false for anything else that went wrong", () => {
    expect(isGone(err(400, "Account is not linked to Facebook"))).toBe(false)
    expect(isGone(err(500, "Internal server error"))).toBe(false)
    expect(isGone(new TypeError("Failed to fetch"))).toBe(false)
    expect(isGone(null)).toBe(false)
  })
})

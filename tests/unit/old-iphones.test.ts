import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}

// Before iOS 16.4 a pattern that looks behind is a syntax error, so every page
// with that file in it fails to open. The build does not rewrite patterns.
it("no pattern looks behind, which older iPhones can't read", () => {
  const paths = ["app", "components", "hooks", "lib", "services"].flatMap(sources)
  expect(paths.length).toBeGreaterThan(100)
  expect(paths.filter((path) => /\(\?<[=!]/.test(readFileSync(path, "utf8")))).toEqual([])
})

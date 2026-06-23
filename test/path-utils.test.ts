import { test } from "node:test"
import assert from "node:assert/strict"
import path from "node:path"

test("resolvePath handles absolute Unix paths", async () => {
  const { resolvePath } = await import("../src/utils/path.js")
  assert.equal(resolvePath("/tmp/foo", "/home/user"), "/tmp/foo")
})

test("resolvePath handles absolute Windows paths", async () => {
  const { resolvePath } = await import("../src/utils/path.js")
  const result = resolvePath("C:\\Users\\test", "/home/user")
  assert.equal(result, path.resolve("C:\\Users\\test"))
})

test("resolvePath handles relative paths", async () => {
  const { resolvePath } = await import("../src/utils/path.js")
  const result = resolvePath("foo/bar.txt", "/home/user")
  assert.equal(result, path.resolve("/home/user", "foo/bar.txt"))
})

test("resolveOptionalPath returns cwd when input is empty", async () => {
  const { resolveOptionalPath } = await import("../src/utils/path.js")
  assert.equal(resolveOptionalPath(undefined, "/home/user"), "/home/user")
  assert.equal(resolveOptionalPath("", "/home/user"), "/home/user")
})

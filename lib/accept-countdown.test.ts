/** @jest-environment node */
import { acceptCountdown } from "./accept-countdown"

const now = Date.parse("2026-12-07T10:00:00.000Z")
const at = (ms: number) => new Date(now + ms).toISOString()

it("counts down to the server's deadline, whatever the window length", () => {
  expect(acceptCountdown(at(360_000), now)).toEqual({ label: "6:00", urgent: false })
  expect(acceptCountdown(at(120_000), now)).toEqual({ label: "2:00", urgent: false })
  expect(acceptCountdown(at(30_000), now)).toEqual({ label: "0:30", urgent: true })
})

it("says the time is up once the deadline has passed", () => {
  expect(acceptCountdown(at(-1_000), now)).toEqual({ label: "vaqt tugadi", urgent: true })
})

it("has nothing to count without a deadline", () => {
  expect(acceptCountdown(null, now)).toBeNull()
  expect(acceptCountdown(undefined, now)).toBeNull()
})

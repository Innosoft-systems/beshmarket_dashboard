import { act, render, screen } from "@testing-library/react"
import { OrderTimer } from "./OrderTimer"

const now = Date.parse("2026-12-07T10:00:00.000Z")

beforeEach(() => jest.useFakeTimers({ now }))
afterEach(() => jest.useRealTimers())

it("counts down to a pending order's accept deadline", () => {
  render(
    <OrderTimer
      createdAt={new Date(now).toISOString()}
      acceptDeadline={new Date(now + 360_000).toISOString()}
    />,
  )
  expect(screen.getByText("Qabul: 6:00")).toBeInTheDocument()
  act(() => { jest.advanceTimersByTime(61_000) })
  expect(screen.getByText("Qabul: 4:59")).toBeInTheDocument()
})

it("counts up from createdAt when there is no deadline", () => {
  render(<OrderTimer createdAt={new Date(now - 90_000).toISOString()} />)
  expect(screen.getByText("1:30")).toBeInTheDocument()
})

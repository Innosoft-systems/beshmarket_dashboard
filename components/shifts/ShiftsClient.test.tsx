import { render, screen } from "@testing-library/react"
import { ShiftsClient } from "./ShiftsClient"

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }) }))
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
jest.mock("@/lib/actions/shifts", () => ({
  deleteSlotAction: jest.fn(),
  createSlotAction: jest.fn(),
  updateSlotAction: jest.fn(),
  bulkCreateSlotsAction: jest.fn(),
}))

describe("ShiftsClient", () => {
  // A `//` comment written between JSX tags is rendered as text; this one
  // was printed above the table for every admin.
  it("does not render source comments as page text", () => {
    render(
      <ShiftsClient
        initialData={{ data: [], total: 0, pages: 1, page: 1 }}
        initialFilters={{ date: "", zone_name: "", page: 1 }}
        stats={{ total: 0, active: 0, booked: 0 }}
      />,
    )
    expect(screen.getByRole("table")).toBeInTheDocument()
    expect(screen.queryByText(/overflow-x-auto/)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\/\/ /)
  })
})

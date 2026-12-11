import { render, screen } from "@testing-library/react"
import { PenaltiesClient } from "./PenaltiesClient"

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }) }))
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
jest.mock("@/lib/actions/penalties", () => ({
  approvePenaltyAction: jest.fn(),
  waivePenaltyAction: jest.fn(),
}))

describe("PenaltiesClient", () => {
  // A `//` comment written between JSX tags is rendered as text; this one
  // was printed above the table for every admin.
  it("does not render source comments as page text", () => {
    render(
      <PenaltiesClient
        initialData={{ data: [], total: 0, pages: 1, page: 1 }}
        initialFilters={{ status: "all", reason: "all", page: 1, search: "" }}
      />,
    )
    expect(screen.getByRole("table")).toBeInTheDocument()
    expect(screen.queryByText(/overflow-x-auto/)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\/\/ /)
  })
})

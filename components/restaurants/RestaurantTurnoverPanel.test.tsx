import { render, screen, within } from "@testing-library/react"
import { RestaurantTurnoverPanel, type TurnoverData } from "./RestaurantTurnoverPanel"
import { som as rawSom } from "@/lib/format"

// toHaveTextContent collapses the locale's thin spaces in the DOM, not in the expected string.
const som = (n: number) => rawSom(n).replace(/\s+/g, " ")

const bucket = (gmv: number, orders: number, commission = 0) => ({
  gmv,
  subtotal: gmv - orders * 10_000,
  commission,
  orders,
  restaurant_earnings: gmv - orders * 10_000 - commission,
  avg_check: orders ? Math.round(gmv / orders) : 0,
})

const data: TurnoverData = {
  all_time: bucket(220_000, 4, 5_000),
  last_30: bucket(0, 0),
  monthly: [
    { period: "2026-09", ...bucket(50_000, 2) },
    { period: "2026-08", ...bucket(170_000, 2, 5_000) },
  ],
}

it("shows all-time and per-month raw turnover, newest month first, with a total row", () => {
  render(<RestaurantTurnoverPanel data={data} />)

  expect(screen.getByText("Aylanma (butun davr)").parentElement).toHaveTextContent(som(220_000))

  const rows = screen.getAllByRole("row")
  // header, 2 months, total
  expect(rows).toHaveLength(4)
  expect(within(rows[1]).getByText("Sen 26")).toBeInTheDocument()
  expect(rows[1]).toHaveTextContent(som(50_000))
  expect(within(rows[2]).getByText("Avg 26")).toBeInTheDocument()
  expect(rows[2]).toHaveTextContent(som(170_000))
  expect(rows[3]).toHaveTextContent("Jami")
  expect(rows[3]).toHaveTextContent(som(220_000))
})

it("says so when the venue has no delivered orders yet", () => {
  render(
    <RestaurantTurnoverPanel data={{ all_time: bucket(0, 0), last_30: bucket(0, 0), monthly: [] }} />,
  )
  expect(screen.getByText("Yetkazilgan buyurtmalar yo'q")).toBeInTheDocument()
  expect(screen.queryByText("Jami")).not.toBeInTheDocument()
})

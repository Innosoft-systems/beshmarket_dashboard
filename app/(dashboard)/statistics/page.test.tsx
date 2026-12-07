import { render, screen, within } from "@testing-library/react"
import { apiRequest } from "@/lib/api/client"
import { som as rawSom } from "@/lib/format"

// toHaveTextContent collapses the locale's thin spaces in the DOM, not in the expected string.
const som = (n: number) => rawSom(n).replace(/\s+/g, " ")
import StatisticsPage from "./page"

jest.mock("@/lib/auth/session", () => ({ getAccessToken: jest.fn(async () => "token") }))
jest.mock("@/lib/api/client", () => ({ apiRequest: jest.fn() }))
// Recharts needs a measured layout; the numbers under test are in tiles and tables.
jest.mock("@/components/charts/FinanceCharts", () => ({
  ...jest.requireActual("@/components/charts/FinanceCharts"),
  DailyGmvChart: () => null,
  IncomeBreakdownChart: () => null,
  IncomeVsCostChart: () => null,
  PaymentMethodChart: () => null,
  StatusChart: () => null,
  TopVenuesChart: () => null,
}))

const api = apiRequest as jest.MockedFunction<typeof apiRequest>

const bucket = (gmv: number, orders: number) => ({
  gmv,
  subtotal: gmv - orders * 10_000,
  commission: 0,
  service_fee: 0,
  delivery_fee: 0,
  courier_payout: 0,
  discount: 0,
  orders,
  restaurant_earnings: gmv - orders * 10_000,
  delivery_margin: 0,
  platform_net: 0,
  avg_check: orders ? Math.round(gmv / orders) : 0,
  take_rate: 0,
})

const financials = {
  all_time: bucket(275_000_000, 600),
  today: bucket(0, 0),
  last_30: bucket(72_000_000, 150),
  prev_30: bucket(0, 0),
  growth: { gmv: 0, orders: 0, platform_net: 0 },
  cancelled_30: { orders: 0, lost: 0 },
  daily: [],
  monthly: [
    { period: "2026-08", ...bucket(100_000_000, 200) },
    { period: "2026-09", ...bucket(175_000_000, 400) },
  ],
  by_payment: [],
  by_status: [],
  top_venues: [],
}

function mockApi(venues = [{ _id: "r1", name: "Semya", type: "restaurant", ...bucket(90_000_000, 180) }]) {
  api.mockImplementation(async (path: string) => {
    if (path === "/orders/stats/financials") return { success: true, data: financials } as never
    if (path.startsWith("/orders/stats/venues")) {
      return { success: true, data: { period: "x", total: bucket(90_000_000, 180), venues } } as never
    }
    throw new Error(`unexpected ${path}`)
  })
}

const venuePaths = () => api.mock.calls.map(c => c[0]).filter(p => p.startsWith("/orders/stats/venues"))

beforeEach(() => api.mockReset())

it("shows all-time turnover and order count next to the 30-day figures", async () => {
  mockApi()
  render(await StatisticsPage({ searchParams: Promise.resolve({}) }))

  expect(screen.getByText("Aylanma (30 kun)").closest("div")?.parentElement).toHaveTextContent(som(72_000_000))
  expect(screen.getByText("Aylanma (butun davr)").closest("div")?.parentElement).toHaveTextContent(som(275_000_000))
  expect(screen.getByText("Buyurtmalar (butun davr)").closest("div")?.parentElement).toHaveTextContent("600 ta")
})

it("lists every month since launch, each linking to that month's venue breakdown", async () => {
  mockApi()
  render(await StatisticsPage({ searchParams: Promise.resolve({}) }))

  const months = screen.getByRole("heading", { name: "Oylar kesimida" }).closest("section")!
  expect(within(months).getByRole("link", { name: "Avg 26" })).toHaveAttribute("href", "/statistics?period=2026-08#venues")
  expect(within(months).getByRole("link", { name: "Sen 26" })).toHaveAttribute("href", "/statistics?period=2026-09#venues")
  expect(within(months).getByText("Jami").closest("tr")).toHaveTextContent(som(275_000_000))
})

it("asks for the last 30 days by default and for the chosen period otherwise", async () => {
  mockApi()
  render(await StatisticsPage({ searchParams: Promise.resolve({}) }))
  expect(venuePaths()).toEqual(["/orders/stats/venues?period=30d"])

  api.mockClear()
  render(await StatisticsPage({ searchParams: Promise.resolve({ period: "2026-08" }) }))
  expect(venuePaths()).toEqual(["/orders/stats/venues?period=2026-08"])
  expect(screen.getByRole("heading", { name: /Joylar kesimida — Avg 26/ })).toBeInTheDocument()
})

it("falls back to 30 days for a malformed period", async () => {
  mockApi()
  render(await StatisticsPage({ searchParams: Promise.resolve({ period: "2026-13" }) }))
  expect(venuePaths()).toEqual(["/orders/stats/venues?period=30d"])
})

it("renders every venue with its turnover and offers 30 days, all time and each month", async () => {
  mockApi()
  render(await StatisticsPage({ searchParams: Promise.resolve({ period: "all" }) }))

  const nav = screen.getByRole("navigation", { name: "Davr" })
  const links = within(nav).getAllByRole("link")
  expect(links.map(l => l.textContent)).toEqual(["Oxirgi 30 kun", "Butun davr", "Sen 26", "Avg 26"])
  expect(within(nav).getByRole("link", { name: "Butun davr" })).toHaveAttribute("aria-current", "page")

  const venue = screen.getByRole("link", { name: "Semya" })
  expect(venue).toHaveAttribute("href", "/restaurants/r1")
  expect(venue.closest("tr")).toHaveTextContent(som(90_000_000))
})

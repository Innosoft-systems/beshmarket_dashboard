import { collectAllPages, toExportRow, usersSheetRows } from "./users-export"
import type { User } from "@/types"

const user = (over: Partial<User> = {}): User => ({
  _id: "u1",
  full_name: "Ali Valiyev",
  phone: "+998901234567",
  role: "client",
  is_verified: true,
  is_blocked: false,
  createdAt: "2026-10-26T14:56:00.000Z",
  ...over,
})

describe("collectAllPages", () => {
  it("walks page 1..totalPages and keeps the order", async () => {
    const fetchPage = jest.fn(async (page: number) => ({ data: [`p${page}a`, `p${page}b`], totalPages: 3 }))
    await expect(collectAllPages(fetchPage)).resolves.toEqual(["p1a", "p1b", "p2a", "p2b", "p3a", "p3b"])
    expect(fetchPage.mock.calls.map((c) => c[0])).toEqual([1, 2, 3])
  })

  it("asks once when everything fits on one page", async () => {
    const fetchPage = jest.fn(async () => ({ data: [1, 2], totalPages: 1 }))
    await expect(collectAllPages(fetchPage)).resolves.toEqual([1, 2])
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })

  it("stops on an empty page even if the page count says there is more", async () => {
    const fetchPage = jest.fn(async (page: number) => ({ data: page === 1 ? ["a"] : [], totalPages: 50 }))
    await expect(collectAllPages(fetchPage)).resolves.toEqual(["a"])
    expect(fetchPage).toHaveBeenCalledTimes(2)
  })

  it("lets a failed page reject the whole export", async () => {
    const fetchPage = jest.fn(async (page: number) => {
      if (page === 2) throw new Error("boom")
      return { data: ["a"], totalPages: 3 }
    })
    await expect(collectAllPages(fetchPage)).rejects.toThrow("boom")
  })
})

describe("toExportRow", () => {
  it("keeps only the sheet fields and flattens order stats", () => {
    const row = toExportRow(
      user({
        avatar: "x.png",
        order_stats: {
          orders_count: 7, delivered_count: 5, cancelled_count: 2, total_spent: 350000,
          first_order_at: null, last_order_at: null,
        },
      }),
    )
    expect(row).toEqual({
      full_name: "Ali Valiyev",
      phone: "+998901234567",
      role: "client",
      is_blocked: false,
      createdAt: "2026-10-26T14:56:00.000Z",
      orders_count: 7,
      total_spent: 350000,
    })
  })

  it("counts zero orders when the stats are missing", () => {
    expect(toExportRow(user())).toMatchObject({ orders_count: 0, total_spent: 0 })
  })
})

describe("usersSheetRows", () => {
  const label = (r: string) => ({ client: "Mijoz", kuryer: "Kuryer" })[r] ?? r

  it("has the columns in order: №, name, phone, orders, total, registered, role, status", () => {
    const [row] = usersSheetRows([toExportRow(user())], label)
    expect(Object.keys(row)).toEqual([
      "№", "F.I.SH", "Telefon", "Buyurtmalar", "Jami xarid (so'm)", "Ro'yxatdan o'tgan", "Rol", "Holati",
    ])
  })

  it("fills the cells, keeping the phone as text and the date in Tashkent time", () => {
    const rows = usersSheetRows(
      [
        { ...toExportRow(user()), orders_count: 3, total_spent: 120000 },
        // 21:30 UTC is already the next day in Tashkent (UTC+5)
        toExportRow(user({ full_name: undefined, phone: "+998935550000", role: "kuryer", is_blocked: true, createdAt: "2026-10-26T21:30:00.000Z" })),
      ],
      label,
    )
    expect(rows[0]).toEqual({
      "№": 1,
      "F.I.SH": "Ali Valiyev",
      "Telefon": "+998901234567",
      "Buyurtmalar": 3,
      "Jami xarid (so'm)": 120000,
      "Ro'yxatdan o'tgan": "26.10.2026",
      "Rol": "Mijoz",
      "Holati": "Faol",
    })
    expect(rows[1]).toMatchObject({
      "№": 2,
      "F.I.SH": "",
      "Telefon": "+998935550000",
      "Ro'yxatdan o'tgan": "27.10.2026",
      "Rol": "Kuryer",
      "Holati": "Bloklangan",
    })
    expect(typeof rows[1]["Telefon"]).toBe("string")
  })
})

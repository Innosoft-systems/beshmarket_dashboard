import { exportUsersAction } from "./users"
import { getAccessToken, getSessionRole } from "@/lib/auth/session"
import { apiRequest } from "@/lib/api/client"

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }))
jest.mock("@/lib/auth/session", () => ({ getAccessToken: jest.fn(), getSessionRole: jest.fn() }))
jest.mock("@/lib/api/client", () => {
  class ApiError extends Error {
    constructor(public statusCode: number, message: string) {
      super(message)
    }
  }
  return { apiRequest: jest.fn(), ApiError }
})

const token = getAccessToken as jest.MockedFunction<typeof getAccessToken>
const role = getSessionRole as jest.MockedFunction<typeof getSessionRole>
const request = apiRequest as jest.MockedFunction<typeof apiRequest>

const apiUser = (i: number) => ({
  _id: `u${i}`,
  full_name: `User ${i}`,
  phone: `+99890000${String(i).padStart(4, "0")}`,
  role: "client",
  is_verified: true,
  is_blocked: false,
  createdAt: "2026-10-26T10:00:00.000Z",
  order_stats: { orders_count: i, delivered_count: i, cancelled_count: 0, total_spent: i * 1000, first_order_at: null, last_order_at: null },
})

/** A fake GET /users with `total` users, honouring page and limit. */
function serveUsers(total: number) {
  request.mockImplementation((async (path: string) => {
    const qs = new URLSearchParams(path.split("?")[1])
    const page = Number(qs.get("page"))
    const limit = Number(qs.get("limit"))
    const from = (page - 1) * limit
    const data = Array.from({ length: Math.max(0, Math.min(limit, total - from)) }, (_, k) => apiUser(from + k + 1))
    return { data: { data, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), hasMore: false } }, status: 200 }
  }) as unknown as typeof apiRequest)
}

const calls = () => request.mock.calls.map((c) => new URLSearchParams((c[0] as string).split("?")[1]))

beforeEach(() => {
  jest.clearAllMocks()
  token.mockResolvedValue("t")
  role.mockResolvedValue("admin")
})

describe("exportUsersAction: access", () => {
  it("refuses without a session", async () => {
    token.mockResolvedValue(undefined)
    await expect(exportUsersAction({})).resolves.toEqual({ success: false, error: "Avtorizatsiyadan o'tilmagan" })
    expect(request).not.toHaveBeenCalled()
  })

  it.each(["restaurant", "kuryer", "client", undefined])("refuses role %p without calling the API", async (r) => {
    role.mockResolvedValue(r)
    await expect(exportUsersAction({})).resolves.toEqual({ success: false, error: "Bu amal uchun ruxsat yo'q" })
    expect(request).not.toHaveBeenCalled()
  })
})

describe("exportUsersAction: all rows", () => {
  it("pages through the whole list at the backend's 200-row cap", async () => {
    serveUsers(1675)
    const result = await exportUsersAction({})
    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data).toHaveLength(1675)
    expect(result.data[0]).toEqual({
      full_name: "User 1",
      phone: "+998900000001",
      role: "client",
      is_blocked: false,
      createdAt: "2026-10-26T10:00:00.000Z",
      orders_count: 1,
      total_spent: 1000,
    })
    expect(result.data[1674].phone).toBe("+998900001675")
    expect(calls().map((q) => q.get("page"))).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"])
    expect(calls().every((q) => q.get("limit") === "200")).toBe(true)
    expect(request.mock.calls[0][1]).toEqual({ method: "GET", accessToken: "t" })
  })

  it("passes the list's filters on every page and leaves empty ones out", async () => {
    serveUsers(450)
    await exportUsersAction({ search: "998", role: "client", is_blocked: "false" })
    expect(calls()).toHaveLength(3)
    for (const q of calls()) {
      expect(q.get("search")).toBe("998")
      expect(q.get("role")).toBe("client")
      expect(q.get("is_blocked")).toBe("false")
    }

    request.mockClear()
    await exportUsersAction({ search: "", role: "", is_blocked: "" })
    const [q] = calls()
    expect([...q.keys()].sort()).toEqual(["limit", "page"])
  })

  it("returns an empty list when nothing matches", async () => {
    serveUsers(0)
    await expect(exportUsersAction({ role: "kuryer" })).resolves.toEqual({ success: true, data: [] })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it("turns an API error into a message, not a half-filled file", async () => {
    const { ApiError } = jest.requireMock("@/lib/api/client")
    serveUsers(1000)
    const served = request.getMockImplementation()!
    request.mockImplementation((async (path: string, opts: unknown) => {
      if (path.includes("page=3")) throw new ApiError(429, "Juda ko'p so'rov")
      return served(path, opts as never)
    }) as unknown as typeof apiRequest)
    await expect(exportUsersAction({})).resolves.toEqual({ success: false, error: "Juda ko'p so'rov" })
  })
})

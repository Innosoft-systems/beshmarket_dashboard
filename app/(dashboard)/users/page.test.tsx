import UsersPage from "./page"
import { getUsers } from "@/lib/api/users"

/**
 * Which page the users list asks for, and the past-the-end redirect shared
 * with the orders list. The server component is called directly.
 */

jest.mock("@/lib/auth/session", () => ({ getAccessToken: jest.fn().mockResolvedValue("token") }))
jest.mock("@/lib/api/users", () => ({ getUsers: jest.fn() }))
jest.mock("@/components/users/UsersTableClient", () => ({ UsersTableClient: () => null }))
jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  },
  unstable_rethrow: (err: unknown) => {
    if (err instanceof Error && /^NEXT_REDIRECT/.test(err.message)) throw err
  },
}))

const mockedGetUsers = getUsers as jest.MockedFunction<typeof getUsers>

const serve = (page: number, totalPages: number) =>
  mockedGetUsers.mockResolvedValue({
    data: { data: [], pagination: { page, limit: 10, total: totalPages * 10, totalPages, hasMore: false } },
    status: 200,
  })

const renderPage = (sp: Record<string, string> = {}) =>
  UsersPage({ searchParams: Promise.resolve(sp) }) as Promise<{ props: { currentPage: number; totalPages: number } }>

beforeEach(() => mockedGetUsers.mockReset())

describe("users list page param", () => {
  it.each([
    ["5", 5],
    ["5.7", 5],
    ["abc", 1],
    ["-3", 1],
    [undefined, 1],
  ])("?page=%p asks the API for page %p", async (raw, expected) => {
    serve(expected, 168)
    await renderPage(raw === undefined ? {} : { page: raw })
    expect(mockedGetUsers.mock.calls[0][0]).toMatchObject({ page: expected, limit: 10 })
  })

  it("hands the page count to the table", async () => {
    serve(3, 168)
    const el = await renderPage({ page: "3" })
    expect(el.props).toMatchObject({ currentPage: 3, totalPages: 168 })
  })
})

describe("users list past the last page", () => {
  it("redirects to the last page and keeps the filters", async () => {
    serve(999, 12)
    await expect(renderPage({ page: "999", role: "client", search: "998" })).rejects.toThrow(
      "NEXT_REDIRECT:/users?role=client&search=998&page=12",
    )
  })

  it("drops ?page= when the filtered list has a single page", async () => {
    serve(4, 1)
    await expect(renderPage({ page: "4", role: "kuryer" })).rejects.toThrow("NEXT_REDIRECT:/users?role=kuryer")
  })

  it("does not redirect inside the range", async () => {
    serve(12, 12)
    await expect(renderPage({ page: "12" })).resolves.toBeTruthy()
  })
})

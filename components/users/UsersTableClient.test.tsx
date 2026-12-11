import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "sonner"
import * as XLSX from "xlsx"
import { exportUsersAction } from "@/app/(dashboard)/users/actions"
import { installPointerEventPolyfill } from "@/components/integrations/fixtures"
import type { User } from "@/types"
import { UsersTableClient } from "./UsersTableClient"

installPointerEventPolyfill()

const replace = jest.fn()
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh: jest.fn(), push: jest.fn() }),
  usePathname: () => "/users",
  useSearchParams: () => new URLSearchParams("role=client"),
}))
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }))
jest.mock("@/app/(dashboard)/users/actions", () => ({
  blockUserAction: jest.fn(),
  unblockUserAction: jest.fn(),
  deleteUserAction: jest.fn(),
  exportUsersAction: jest.fn(),
}))
jest.mock("xlsx", () => ({
  utils: {
    json_to_sheet: jest.fn(() => ({})),
    book_new: jest.fn(() => ({})),
    book_append_sheet: jest.fn(),
  },
  writeFile: jest.fn(),
}))
jest.mock("@/lib/subscribers-period", () => ({
  ...jest.requireActual("@/lib/subscribers-period"),
  todayTashkent: () => "2026-12-11",
}))

const exportUsers = exportUsersAction as jest.MockedFunction<typeof exportUsersAction>

const user: User = {
  _id: "u1",
  full_name: "Ali Valiyev",
  phone: "+998901234567",
  role: "client",
  is_verified: true,
  is_blocked: false,
  createdAt: "2026-10-26T10:00:00.000Z",
}

const filters = { search: "998", role: "client", is_blocked: "false" }

const setup = (props: Partial<React.ComponentProps<typeof UsersTableClient>> = {}) =>
  render(<UsersTableClient initialData={[user]} totalPages={168} currentPage={1} filters={filters} {...props} />)

beforeEach(() => jest.clearAllMocks())

describe("UsersTableClient: Excel export", () => {
  it("exports every user matching the current filters, not just this page", async () => {
    exportUsers.mockResolvedValue({
      success: true,
      data: [
        { full_name: "Ali Valiyev", phone: "+998901234567", role: "client", is_blocked: false, createdAt: "2026-10-26T10:00:00.000Z", orders_count: 4, total_spent: 200000 },
        { full_name: undefined, phone: "+998935550000", role: "client", is_blocked: false, createdAt: "2026-10-27T10:00:00.000Z", orders_count: 0, total_spent: 0 },
      ],
    })
    setup()

    await userEvent.setup().click(screen.getByRole("button", { name: "Excel" }))

    await waitFor(() => expect(XLSX.writeFile).toHaveBeenCalled())
    expect(exportUsers).toHaveBeenCalledWith({ search: "998", role: "client", is_blocked: "false" })
    const sheet = (XLSX.utils.json_to_sheet as jest.Mock).mock.calls[0][0]
    expect(sheet).toHaveLength(2)
    expect(sheet[0]).toMatchObject({ "F.I.SH": "Ali Valiyev", "Telefon": "+998901234567", "Buyurtmalar": 4, "Rol": "Mijoz", "Holati": "Faol" })
    expect(XLSX.utils.book_append_sheet).toHaveBeenCalledWith(expect.anything(), expect.anything(), "Foydalanuvchilar")
    expect((XLSX.writeFile as jest.Mock).mock.calls[0][1]).toBe("foydalanuvchilar_2026-12-11.xlsx")
    expect(toast.success).toHaveBeenCalledWith("2 ta foydalanuvchi eksport qilindi")
  })

  it("shows the progress label and blocks a second click while exporting", async () => {
    let finish!: (v: Awaited<ReturnType<typeof exportUsersAction>>) => void
    exportUsers.mockReturnValue(new Promise((r) => { finish = r }))
    setup()

    await userEvent.setup().click(screen.getByRole("button", { name: "Excel" }))

    const busy = await screen.findByRole("button", { name: "Yuklanmoqda..." })
    expect(busy).toBeDisabled()
    finish({ success: true, data: [] })
    expect(await screen.findByRole("button", { name: "Excel" })).toBeEnabled()
  })

  it("writes no file and says why when the action fails or nothing matches", async () => {
    exportUsers.mockResolvedValueOnce({ success: false, error: "Bu amal uchun ruxsat yo'q" })
    setup()
    const ue = userEvent.setup()

    await ue.click(screen.getByRole("button", { name: "Excel" }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Bu amal uchun ruxsat yo'q"))

    exportUsers.mockResolvedValueOnce({ success: true, data: [] })
    await ue.click(await screen.findByRole("button", { name: "Excel" }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Eksport uchun foydalanuvchi topilmadi"))

    expect(XLSX.writeFile).not.toHaveBeenCalled()
  })
})

describe("UsersTableClient: pagination", () => {
  it("offers the orders page's jump-to-page and keeps the filters in the URL", async () => {
    setup()
    const ue = userEvent.setup()

    await ue.type(screen.getByLabelText("Sahifa raqami"), "120")
    await ue.click(screen.getByRole("button", { name: "O'tish" }))

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/users?role=client&page=120"))
  })

  it("hides the jump when there is a single page", () => {
    setup({ totalPages: 1 })
    expect(screen.queryByLabelText("Sahifa raqami")).not.toBeInTheDocument()
  })
})

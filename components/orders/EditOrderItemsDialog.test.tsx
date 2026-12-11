/** @jest-environment jsdom */
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  editOrderItemsAction,
  loadOrderEditProductsAction,
  previewOrderItemsAction,
} from "@/lib/actions/orders"
import { EditOrderItemsDialog } from "./EditOrderItemsDialog"
import { OrderDetailClient } from "./OrderDetailClient"

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: jest.fn(), push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/restaurant/orders/o1",
  useSearchParams: () => new URLSearchParams(),
}))
jest.mock("@/lib/actions/orders", () => ({
  updateOrderStatusAction: jest.fn(),
  updateKitchenStatusAction: jest.fn(),
  cancelOrderAction: jest.fn(),
  assignCourierAction: jest.fn(),
  loadOrderEditProductsAction: jest.fn(),
  previewOrderItemsAction: jest.fn(),
  editOrderItemsAction: jest.fn(),
}))
jest.mock("@/lib/order-alarm", () => ({ stopOrderAlarm: jest.fn() }))
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }))

const order = {
  _id: "o1",
  order_number: "EX-2026-000101",
  status: "accepted",
  kitchen_status: "preparing",
  payment_method: "cash",
  payment_status: "pending",
  items: [
    { product_id: "lavash", product_name: "Lavash", quantity: 2, unit_price: 28000, line_total: 56000 },
    { product_id: "pepsi", product_name: "Pepsi 1.5L", quantity: 1, unit_price: 14000, line_total: 14000 },
  ],
  subtotal: 70000, delivery_fee: 9000, service_fee: 1400, discount: 0, total: 80400,
  createdAt: "2026-12-11T10:00:00.000Z",
  updatedAt: "2026-12-11T10:05:00.000Z",
  client_id: { full_name: "Ali", phone: "+998" },
  restaurant_id: { name: "Besh Lavash", type: "restaurant" },
}

const products = {
  data: [
    { _id: "fanta", name: "Fanta 1.5L", image: null, price: 14000, stock: null, requires_modifiers: false, variants: [] },
    { _id: "cola", name: "Coca-Cola", image: null, price: 15000, stock: 0, requires_modifiers: false, variants: [] },
    {
      _id: "sok", name: "Sok", image: null, price: 0, stock: null, requires_modifiers: false,
      variants: [{ _id: "v1", label: "1L", price: 12000, stock: 4 }],
    },
    { _id: "pizza", name: "Pitsa", image: null, price: 60000, stock: null, requires_modifiers: true, variants: [] },
  ],
  pagination: { total: 3000, page: 1, limit: 20, totalPages: 150 },
}

const totals = (subtotal: number, total: number) => ({ subtotal, delivery_fee: 9000, service_fee: 1400, discount: 0, total })

const previewMock = previewOrderItemsAction as jest.Mock
const editMock = editOrderItemsAction as jest.Mock
const productsMock = loadOrderEditProductsAction as jest.Mock

beforeEach(() => {
  jest.clearAllMocks()
  productsMock.mockResolvedValue({ success: true, data: products })
  previewMock.mockImplementation(async (_id: string, body: { items: unknown[] }) => ({
    success: true,
    data: {
      before: totals(70000, 80400),
      after: totals(70000 + 14000 * (body.items.length - 1), 80400 + 14000 * (body.items.length - 1)),
      difference: 14000 * (body.items.length - 1),
      warnings: [],
      allowed: true,
      blocked_reason: null,
      updated_at: order.updatedAt,
    },
  }))
  editMock.mockResolvedValue({ success: true })
})

const renderDialog = (over: Record<string, unknown> = {}) => {
  const onSaved = jest.fn()
  const onOpenChange = jest.fn()
  render(<EditOrderItemsDialog order={{ ...order, ...over }} open onOpenChange={onOpenChange} onSaved={onSaved} />)
  return { onSaved, onOpenChange }
}

const saveButton = () => screen.getByRole("button", { name: "O'zgarishlarni saqlash" })

describe("EditOrderItemsDialog", () => {
  it("lists the current items and the venue's products (server-side search)", async () => {
    renderDialog()
    const lines = screen.getAllByTestId("draft-line")
    expect(lines.map((l) => within(l).getByText(/Lavash|Pepsi/).textContent)).toEqual(["Lavash", "Pepsi 1.5L"])
    expect(await screen.findByText("Fanta 1.5L")).toBeInTheDocument()
    expect(productsMock).toHaveBeenCalledWith("o1", "", 1)
    expect(screen.getByText(/Hali o'zgarish yo'q/)).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it("replaces Pepsi with Fanta: shows the new total and difference, then saves", async () => {
    const { onSaved } = renderDialog()
    await userEvent.click(screen.getByRole("button", { name: "Pepsi 1.5Lni olib tashlash" }))
    expect(screen.getByText("Olib tashlanadi")).toBeInTheDocument()
    await userEvent.click(await screen.findByRole("button", { name: "Fanta 1.5Lni qo'shish" }))
    expect(screen.getByText("Yangi")).toBeInTheDocument()

    await waitFor(() =>
      expect(previewMock).toHaveBeenLastCalledWith("o1", {
        items: [{ source_index: 0, quantity: 2 }, { product_id: "fanta", quantity: 1 }],
        expected_updated_at: order.updatedAt,
      }),
    )
    const summary = await screen.findByTestId("order-edit-totals")
    await waitFor(() => expect(within(summary).getByText(/Yangi jami/)).toBeInTheDocument())
    expect(within(summary).getByText(/Farq: \+14/)).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText(/Izoh/), "Pepsi qolmagan")
    await waitFor(() => expect(saveButton()).toBeEnabled())
    await userEvent.click(saveButton())
    expect(editMock).toHaveBeenCalledWith("o1", {
      items: [{ source_index: 0, quantity: 2 }, { product_id: "fanta", quantity: 1 }],
      note: "Pepsi qolmagan",
      expected_updated_at: order.updatedAt,
    })
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it("adds one with +, and restores a removed line", async () => {
    renderDialog()
    await userEvent.click(screen.getByRole("button", { name: "Lavash: ko'paytirish" }))
    expect(screen.getByLabelText("Lavash soni")).toHaveTextContent("3")
    expect(screen.getByText(/avval 2 ta/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Pepsi 1.5Lni olib tashlash" }))
    await userEvent.click(screen.getByRole("button", { name: "Pepsi 1.5Lni qaytarish" }))
    expect(screen.queryByText("Olib tashlanadi")).not.toBeInTheDocument()
    await waitFor(() =>
      expect(previewMock).toHaveBeenLastCalledWith("o1", expect.objectContaining({
        items: [{ source_index: 0, quantity: 3 }, { source_index: 1, quantity: 1 }],
      })),
    )
  })

  it("variant products add the chosen variant; out-of-stock and required add-ons cannot be added", async () => {
    renderDialog()
    expect(await screen.findByRole("button", { name: "Coca-Colani qo'shish" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Pitsani qo'shish" })).toBeDisabled()
    expect(screen.getByText(/Majburiy qo'shimcha/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Sok 1Lni qo'shish" }))
    await waitFor(() =>
      expect(previewMock).toHaveBeenLastCalledWith("o1", expect.objectContaining({
        items: expect.arrayContaining([{ product_id: "sok", variant_id: "v1", quantity: 1 }]),
      })),
    )
  })

  it("searches and pages on the server", async () => {
    renderDialog()
    await screen.findByText("Fanta 1.5L")
    expect(screen.getByText(/Jami 3[\s .,]?000 ta/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText("Mahsulot qidirish"), "fan")
    await waitFor(() => expect(productsMock).toHaveBeenLastCalledWith("o1", "fan", 1))
    await userEvent.click(screen.getByRole("button", { name: "Keyingi sahifa" }))
    await waitFor(() => expect(productsMock).toHaveBeenLastCalledWith("o1", "fan", 2))
  })

  it("shows the server's block (paid online order) and keeps save disabled", async () => {
    previewMock.mockResolvedValue({
      success: true,
      data: {
        before: totals(70000, 80400), after: totals(84000, 94400), difference: 14000, warnings: [],
        allowed: false, blocked_reason: "Buyurtma Payme orqali onlayn to'langan, shuning uchun uning summasini o'zgartirib bo'lmaydi.",
        updated_at: order.updatedAt,
      },
    })
    renderDialog({ payment_method: "payme", payment_status: "paid" })
    expect(screen.getByText(/Onlayn to'lov: summani o'zgartirib bo'lmaydi/)).toBeInTheDocument()
    await userEvent.click(await screen.findByRole("button", { name: "Fanta 1.5Lni qo'shish" }))
    expect(await screen.findByRole("alert")).toHaveTextContent(/onlayn to'langan/)
    expect(saveButton()).toBeDisabled()
  })

  it("an empty basket asks for a cancellation instead and never calls the server", async () => {
    renderDialog()
    await userEvent.click(screen.getByRole("button", { name: "Lavashni olib tashlash" }))
    await userEvent.click(screen.getByRole("button", { name: "Pepsi 1.5Lni olib tashlash" }))
    expect(screen.getByText(/buyurtmani bekor qiling/)).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 450))
    expect(previewMock).not.toHaveBeenCalled()
    expect(saveButton()).toBeDisabled()
  })

  it("a page refresh mid-edit does not move the draft onto the new order: the snapshot's updatedAt is sent", async () => {
    const onSaved = jest.fn()
    const props = { open: true, onOpenChange: jest.fn(), onSaved }
    const { rerender } = render(<EditOrderItemsDialog order={order} {...props} />)
    await userEvent.click(screen.getByRole("button", { name: "Pepsi 1.5Lni olib tashlash" }))

    // router.refresh() after order.status.updated hands over a new prop object
    // for the same version of the order: editing carries on.
    rerender(<EditOrderItemsDialog order={{ ...order }} {...props} />)
    await waitFor(() => expect(saveButton()).toBeEnabled())
    await userEvent.click(saveButton())
    expect(editMock).toHaveBeenLastCalledWith("o1", expect.objectContaining({
      items: [{ source_index: 0, quantity: 2 }],
      expected_updated_at: order.updatedAt,
    }))
  })

  it("if the order changed elsewhere while open, says so, disables save and never sends the new updatedAt", async () => {
    const props = { open: true, onOpenChange: jest.fn(), onSaved: jest.fn() }
    const { rerender } = render(<EditOrderItemsDialog order={order} {...props} />)
    await userEvent.click(screen.getByRole("button", { name: "Pepsi 1.5Lni olib tashlash" }))
    await waitFor(() => expect(saveButton()).toBeEnabled())

    // Someone else edited: the lines moved, and updatedAt changed.
    const moved = {
      ...order,
      updatedAt: "2026-12-11T10:09:00.000Z",
      items: [order.items[1], order.items[0]],
    }
    rerender(<EditOrderItemsDialog order={moved} {...props} />)

    expect(screen.getByText(/Buyurtma boshqa joyda o'zgardi, oynani qayta oching/)).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    // The draft still shows the order as opened.
    expect(screen.getAllByTestId("draft-line").map((l) => l.textContent)).toEqual([expect.stringContaining("Lavash")])
    for (const call of previewMock.mock.calls) expect(call[1].expected_updated_at).toBe(order.updatedAt)
    expect(editMock).not.toHaveBeenCalled()
  })

  it("a failed save keeps the dialog open with the server's message", async () => {
    editMock.mockResolvedValue({ success: false, error: "Buyurtma shu payt boshqa joyda o'zgardi." })
    const { onSaved, onOpenChange } = renderDialog()
    await userEvent.click(screen.getByRole("button", { name: "Lavash: ko'paytirish" }))
    await waitFor(() => expect(saveButton()).toBeEnabled())
    await userEvent.click(saveButton())
    expect(await screen.findByRole("alert")).toHaveTextContent(/boshqa joyda o'zgardi/)
    expect(onSaved).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })
})

describe("OrderDetailClient: Tarkibni o'zgartirish", () => {
  const button = () => screen.queryByRole("button", { name: /Tarkibni o'zgartirish/ })

  it("venue sees it until the courier picks the order up", () => {
    const { unmount } = render(<OrderDetailClient order={order} scope="restaurant" />)
    expect(button()).toBeInTheDocument()
    unmount()
    render(<OrderDetailClient order={{ ...order, status: "picked_up" }} scope="restaurant" />)
    expect(button()).not.toBeInTheDocument()
  })

  it("admin sees it until delivery", () => {
    const { unmount } = render(<OrderDetailClient order={{ ...order, status: "picked_up" }} />)
    expect(button()).toBeInTheDocument()
    unmount()
    render(<OrderDetailClient order={{ ...order, status: "delivered" }} />)
    expect(button()).not.toBeInTheDocument()
  })

  it("opens the editor", async () => {
    render(<OrderDetailClient order={order} scope="restaurant" />)
    await userEvent.click(button()!)
    expect(await screen.findByRole("dialog")).toHaveTextContent("Buyurtma tarkibini o'zgartirish")
  })
})

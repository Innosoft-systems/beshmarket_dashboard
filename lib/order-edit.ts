/**
 * Buyurtma tarkibini tahrirlash (PATCH /orders/:id/items) uchun umumiy
 * mantiq: qoralama (draft) qatorlari va server so'rovi shakli.
 *
 * Server action fayli faqat async funksiya eksport qila oladi, shuning uchun
 * tiplar va sof funksiyalar shu yerda turadi.
 */

/** Restoran kuryer olib ketguncha o'zgartira oladi (server bilan bir xil). */
export const VENUE_EDITABLE_STATUSES = [
  "pending",
  "accepted",
  "assigned",
  "on_the_way_to_restaurant",
  "arrived_at_restaurant",
]

/** Admin yetkazilguncha o'zgartira oladi. */
export const ADMIN_EDITABLE_STATUSES = [
  ...VENUE_EDITABLE_STATUSES,
  "picked_up",
  "on_the_way_to_customer",
  "arrived_at_customer",
  "preparing",
  "ready",
  "on_way",
]

/** Yangi qatorda yoki oshirilgan miqdorda bir qatorga ko'pi bilan. */
export const MAX_LINE_QUANTITY = 100

export const ONLINE_PAYMENT_METHODS = ["payme", "click"]

export function canEditOrderItems(status: string, scope: "admin" | "restaurant"): boolean {
  return (scope === "admin" ? ADMIN_EDITABLE_STATUSES : VENUE_EDITABLE_STATUSES).includes(status)
}

interface OrderLineLike {
  product_id: string | { _id: string }
  product_name: string
  quantity: number
  unit_price: number
  variant_id?: string
  variant_label?: string
  selected_modifiers?: { name_uz: string; quantity?: number }[]
}

export interface DraftLine {
  /** React kaliti: mavjud qator uchun `old-<index>`, yangisi uchun `new-<product>-<variant>`. */
  key: string
  /** Buyurtmadagi mavjud qator indeksi; yangi qatorda bo'lmaydi. */
  source_index?: number
  product_id: string
  variant_id?: string
  name: string
  variant_label?: string
  modifiers?: string
  unit_price: number
  quantity: number
  /** Mavjud qatorning buyurtmadagi miqdori. */
  original_quantity?: number
}

const idOf = (value: string | { _id: string }) => (typeof value === "string" ? value : value?._id)

export function draftFromOrder(items: OrderLineLike[]): DraftLine[] {
  return (items ?? []).map((item, index) => ({
    key: `old-${index}`,
    source_index: index,
    product_id: String(idOf(item.product_id)),
    variant_id: item.variant_id ? String(item.variant_id) : undefined,
    name: item.product_name,
    variant_label: item.variant_label,
    modifiers: item.selected_modifiers?.length
      ? item.selected_modifiers.map((m) => (m.quantity && m.quantity > 1 ? `${m.name_uz} ×${m.quantity}` : m.name_uz)).join(", ")
      : undefined,
    unit_price: item.unit_price,
    quantity: item.quantity,
    original_quantity: item.quantity,
  }))
}

export interface AddableProduct {
  product_id: string
  variant_id?: string
  name: string
  variant_label?: string
  unit_price: number
}

/**
 * Mahsulot qo'shish. Shu mahsulot (shu variant) qatori allaqachon bo'lsa
 * miqdori bittaga oshadi: yangi qo'shilgan qatorda ham, qo'shimchasiz mavjud
 * qatorda ham (mijoz kelishgan narx saqlanadi).
 */
export function addProductToDraft(draft: DraftLine[], product: AddableProduct): DraftLine[] {
  const same = draft.find(
    (line) =>
      line.product_id === product.product_id &&
      (line.variant_id ?? "") === (product.variant_id ?? "") &&
      !line.modifiers,
  )
  if (same) {
    return draft.map((line) =>
      line.key === same.key ? { ...line, quantity: Math.min(line.quantity + 1, quantityCeiling(line)) } : line,
    )
  }
  return [
    ...draft,
    {
      key: `new-${product.product_id}-${product.variant_id ?? ""}`,
      product_id: product.product_id,
      variant_id: product.variant_id,
      name: product.name,
      variant_label: product.variant_label,
      unit_price: product.unit_price,
      quantity: 1,
    },
  ]
}

/** Buyurtmada allaqachon 100 dan ko'p bo'lgan qator o'sha miqdorgacha qolishi mumkin. */
export function quantityCeiling(line: DraftLine): number {
  return Math.max(MAX_LINE_QUANTITY, line.original_quantity ?? 0)
}

export function setLineQuantity(draft: DraftLine[], key: string, quantity: number): DraftLine[] {
  return draft.map((line) =>
    line.key === key ? { ...line, quantity: Math.max(1, Math.min(quantity, quantityCeiling(line))) } : line,
  )
}

export function removeLine(draft: DraftLine[], key: string): DraftLine[] {
  return draft.filter((line) => line.key !== key)
}

/** Olib tashlangan mavjud qatorlar (qaytarish tugmasi uchun). */
export function removedLines(original: DraftLine[], draft: DraftLine[]): DraftLine[] {
  const kept = new Set(draft.map((line) => line.source_index).filter((i): i is number => i !== undefined))
  return original.filter((line) => line.source_index !== undefined && !kept.has(line.source_index))
}

/** Olib tashlangan qatorni asl miqdori bilan o'z o'rniga qaytaradi. */
export function restoreLine(draft: DraftLine[], line: DraftLine): DraftLine[] {
  const restored = { ...line, quantity: line.original_quantity ?? line.quantity }
  const next = [...draft]
  const at = next.findIndex((l) => l.source_index === undefined || (l.source_index ?? 0) > (line.source_index ?? 0))
  next.splice(at === -1 ? next.length : at, 0, restored)
  return next
}

export function isDraftChanged(original: DraftLine[], draft: DraftLine[]): boolean {
  if (original.length !== draft.length) return true
  return draft.some((line) => {
    if (line.source_index === undefined) return true
    return original[line.source_index]?.quantity !== line.quantity
  })
}

export interface EditItemsRequestLine {
  source_index?: number
  product_id?: string
  variant_id?: string
  quantity: number
}

export function draftToRequest(draft: DraftLine[]): EditItemsRequestLine[] {
  return draft.map((line) =>
    line.source_index !== undefined
      ? { source_index: line.source_index, quantity: line.quantity }
      : { product_id: line.product_id, ...(line.variant_id ? { variant_id: line.variant_id } : {}), quantity: line.quantity },
  )
}

// ─── Server javoblari ───────────────────────────────────────────────────────

export interface OrderEditTotals {
  subtotal: number
  delivery_fee: number
  service_fee: number
  discount: number
  total: number
}

export interface OrderEditPreview {
  before: OrderEditTotals
  after: OrderEditTotals
  difference: number
  warnings: string[]
  allowed: boolean
  blocked_reason: string | null
  updated_at: string
}

export interface EditableProductVariant {
  _id: string
  label: string
  price: number
  stock: number
}

export interface EditableProduct {
  _id: string
  name: string
  image: string | null
  price: number
  /** null = qoldiq hisoblanmaydi. */
  stock: number | null
  requires_modifiers: boolean
  variants: EditableProductVariant[]
}

export interface EditableProductsPage {
  data: EditableProduct[]
  pagination: { total: number; page: number; limit: number; totalPages: number }
}

/** "+12 000 so'm" / "−3 000 so'm" / "0 so'm". */
export function signedSom(value: number): string {
  const amount = Math.round(Number(value) || 0)
  const sign = amount > 0 ? "+" : amount < 0 ? "−" : ""
  return `${sign}${Math.abs(amount).toLocaleString("uz-UZ")} so'm`
}

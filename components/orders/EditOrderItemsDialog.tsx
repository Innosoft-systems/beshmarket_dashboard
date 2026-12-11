"use client"

import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, ChevronLeft, ChevronRight, Info, Minus, Plus, Search, Trash2, Undo2 } from "lucide-react"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useDebounce } from "@/hooks/use-debounce"
import { som } from "@/lib/format"
import {
  editOrderItemsAction,
  loadOrderEditProductsAction,
  previewOrderItemsAction,
} from "@/lib/actions/orders"
import {
  addProductToDraft,
  draftFromOrder,
  draftToRequest,
  isDraftChanged,
  ONLINE_PAYMENT_METHODS,
  quantityCeiling,
  removedLines,
  removeLine,
  restoreLine,
  setLineQuantity,
  signedSom,
  type DraftLine,
  type EditableProduct,
  type EditableProductsPage,
  type OrderEditPreview,
} from "@/lib/order-edit"

interface Props {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  order: any
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

/**
 * "Tarkibni o'zgartirish": the venue or an admin removes, replaces, adds or
 * re-quantities items after phoning the customer. Totals are never computed
 * here: every change is priced by the server preview, which uses the same
 * code as checkout, so what the dialog shows is what gets saved.
 */
export function EditOrderItemsDialog({ order, open, onOpenChange, onSaved }: Props) {
  const [saving, setSaving] = useState(false)
  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="sm:max-w-4xl">
        {/* Mounted only while open: every opening starts from the order as it is now. */}
        {open && (
          <EditorBody
            order={order}
            saving={saving}
            setSaving={setSaving}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface PreviewState {
  key: string
  preview?: OrderEditPreview
  error?: string
}

function EditorBody({
  order: liveOrder,
  saving,
  setSaving,
  onClose,
  onSaved,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  order: any
  saving: boolean
  setSaving: (saving: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  // The order as it was when the dialog opened. The page refreshes the prop on
  // every socket event; source_index values in the draft point into THIS
  // order's items, so the request must carry this snapshot's updatedAt and the
  // server answers 409 if the order moved in the meantime.
  const [order] = useState(liveOrder)
  const outdated = Boolean(liveOrder.updatedAt) && liveOrder.updatedAt !== order.updatedAt
  const original = useMemo(() => draftFromOrder(order.items ?? []), [order.items])
  const [draft, setDraft] = useState<DraftLine[]>(original)
  const [note, setNote] = useState("")
  const [saveError, setSaveError] = useState<string | null>(null)

  const changed = isDraftChanged(original, draft)
  const removed = removedLines(original, draft)
  const isOnline = ONLINE_PAYMENT_METHODS.includes(order.payment_method)

  // ── Server preview of the new totals ───────────────────────────────────────
  const requestKey = JSON.stringify(draftToRequest(draft))
  const debouncedKey = useDebounce(requestKey, 350)
  const [previewState, setPreviewState] = useState<PreviewState | null>(null)
  const wantsPreview = changed && draft.length > 0

  useEffect(() => {
    const items = JSON.parse(debouncedKey)
    if (!items.length || !isDraftChanged(original, draft)) return
    let stale = false
    previewOrderItemsAction(order._id, { items, expected_updated_at: order.updatedAt }).then((result) => {
      if (stale) return
      setPreviewState(
        result.success ? { key: debouncedKey, preview: result.data } : { key: debouncedKey, error: result.error },
      )
    })
    return () => {
      stale = true
    }
    // Only the debounced request drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedKey])

  const current = previewState?.key === requestKey ? previewState : null
  const settled = !wantsPreview || current !== null
  const preview = current?.preview ?? null
  const previewError = current?.error ?? null
  const canSave = wantsPreview && settled && !!preview?.allowed && !previewError && !saving && !outdated

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    const result = await editOrderItemsAction(order._id, {
      items: draftToRequest(draft),
      note: note.trim() || undefined,
      expected_updated_at: order.updatedAt,
    })
    setSaving(false)
    if (!result.success) {
      setSaveError(result.error)
      toast.error(result.error)
      return
    }
    toast.success("Buyurtma tarkibi o'zgartirildi")
    onClose()
    onSaved()
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Buyurtma tarkibini o&apos;zgartirish</DialogTitle>
        <DialogDescription>
          {order.order_number} · mijoz bilan kelishib, mahsulotni olib tashlang, almashtiring yoki qo&apos;shing.
        </DialogDescription>
      </DialogHeader>

      {outdated && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Buyurtma boshqa joyda o&apos;zgardi, oynani qayta oching.
        </p>
      )}

      {isOnline && (
        <p className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Onlayn to&apos;lov: summani o&apos;zgartirib bo&apos;lmaydi. Faqat narxi bir xil mahsulotga almashtirish mumkin.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-label="Buyurtmadagi mahsulotlar" className="space-y-2">
          <h3 className="text-sm font-medium">Buyurtmada</h3>
          {draft.length === 0 && (
            <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              Kamida bitta mahsulot qolishi kerak. Hammasini olib tashlash o&apos;rniga buyurtmani bekor qiling.
            </p>
          )}
          <ul className="space-y-2">
            {draft.map((line) => (
              <DraftRow
                key={line.key}
                line={line}
                onQuantity={(q) => setDraft((d) => setLineQuantity(d, line.key, q))}
                onRemove={() => setDraft((d) => removeLine(d, line.key))}
              />
            ))}
          </ul>
          {removed.length > 0 && (
            <div className="space-y-1 pt-1">
              <p className="text-xs font-medium text-muted-foreground">Olib tashlanadi</p>
              <ul className="space-y-1">
                {removed.map((line) => (
                  <li key={line.key} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-1.5 text-sm">
                    <span className="truncate text-muted-foreground line-through">
                      {line.name}
                      {line.variant_label ? ` (${line.variant_label})` : ""} × {line.original_quantity}
                    </span>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setDraft((d) => restoreLine(d, line))}
                      aria-label={`${line.name}ni qaytarish`}
                    >
                      <Undo2 /> Qaytarish
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <ProductPicker
          orderId={order._id}
          onAdd={(product) => setDraft((d) => addProductToDraft(d, product))}
        />
      </div>

      <div className="space-y-2">
        <label htmlFor="order-edit-note" className="text-sm font-medium">
          Izoh <span className="font-normal text-muted-foreground">(ixtiyoriy)</span>
        </label>
        <Textarea
          id="order-edit-note"
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Masalan: Pepsi qolmagan, mijoz bilan kelishib Fanta berildi"
        />
      </div>

      <TotalsSummary
        orderTotal={order.total}
        changed={wantsPreview}
        loading={!settled}
        preview={preview}
        error={saveError ?? previewError}
      />

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Yopish
        </Button>
        <Button onClick={save} disabled={!canSave}>
          {saving ? "Saqlanmoqda..." : "O'zgarishlarni saqlash"}
        </Button>
      </DialogFooter>
    </>
  )
}

function DraftRow({
  line,
  onQuantity,
  onRemove,
}: {
  line: DraftLine
  onQuantity: (quantity: number) => void
  onRemove: () => void
}) {
  const isNew = line.source_index === undefined
  const moved = !isNew && line.quantity !== line.original_quantity
  return (
    <li className="flex items-center gap-3 rounded-lg border px-3 py-2" data-testid="draft-line">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
          <span className="truncate">{line.name}</span>
          {isNew && (
            <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">Yangi</span>
          )}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {[line.variant_label, line.modifiers].filter(Boolean).join(" · ")}
          {line.variant_label || line.modifiers ? " · " : ""}
          {som(line.unit_price)}
          {moved ? ` · avval ${line.original_quantity} ta` : ""}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <Button
          size="icon-sm"
          variant="outline"
          onClick={() => onQuantity(line.quantity - 1)}
          disabled={line.quantity <= 1}
          aria-label={`${line.name}: kamaytirish`}
        >
          <Minus />
        </Button>
        <span className="w-7 text-center text-sm tabular-nums" aria-label={`${line.name} soni`}>
          {line.quantity}
        </span>
        <Button
          size="icon-sm"
          variant="outline"
          onClick={() => onQuantity(line.quantity + 1)}
          disabled={line.quantity >= quantityCeiling(line)}
          aria-label={`${line.name}: ko'paytirish`}
        >
          <Plus />
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={onRemove} aria-label={`${line.name}ni olib tashlash`}>
          <Trash2 className="text-destructive" />
        </Button>
      </div>
    </li>
  )
}

function ProductPicker({
  orderId,
  onAdd,
}: {
  orderId: string
  onAdd: (product: Parameters<typeof addProductToDraft>[1]) => void
}) {
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const debouncedSearch = useDebounce(search, 300)
  const requestKey = `${page}|${debouncedSearch}`
  const [loaded, setLoaded] = useState<{ key: string; page?: EditableProductsPage; error?: string } | null>(null)

  useEffect(() => {
    let stale = false
    loadOrderEditProductsAction(orderId, debouncedSearch, page).then((res) => {
      if (stale) return
      setLoaded(res.success ? { key: requestKey, page: res.data } : { key: requestKey, error: res.error })
    })
    return () => {
      stale = true
    }
    // requestKey is page + debouncedSearch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, requestKey])

  const loading = loaded?.key !== requestKey
  // Keep showing the previous page while the next one loads.
  const result = loaded?.page ?? null
  const error = loaded?.key === requestKey ? loaded.error : null

  const pagination = result?.pagination
  return (
    <section aria-label="Mahsulot qo'shish" className="space-y-2">
      <h3 className="text-sm font-medium">Mahsulot qo&apos;shish</h3>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          placeholder="Nomi, SKU yoki shtrix-kod"
          className="pl-9"
          aria-label="Mahsulot qidirish"
        />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <ul className="max-h-72 space-y-1 overflow-y-auto" aria-busy={loading}>
        {result?.data.map((product) => (
          <ProductRow key={product._id} product={product} onAdd={onAdd} />
        ))}
        {!loading && result && result.data.length === 0 && (
          <li className="p-3 text-center text-xs text-muted-foreground">Mahsulot topilmadi</li>
        )}
      </ul>
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Jami {pagination.total.toLocaleString("uz-UZ")} ta</span>
          <div className="flex items-center gap-1">
            <Button size="icon-sm" variant="outline" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || loading} aria-label="Oldingi sahifa">
              <ChevronLeft />
            </Button>
            <span className="tabular-nums">
              {page} / {pagination.totalPages}
            </span>
            <Button
              size="icon-sm"
              variant="outline"
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= pagination.totalPages || loading}
              aria-label="Keyingi sahifa"
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

function ProductRow({
  product,
  onAdd,
}: {
  product: EditableProduct
  onAdd: (product: Parameters<typeof addProductToDraft>[1]) => void
}) {
  const stockLabel = (stock: number | null) => (stock === null ? "" : ` · qoldi: ${stock}`)
  return (
    <li className="rounded-lg border px-3 py-2" data-testid="product-option">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">{product.name}</p>
          <p className="text-xs text-muted-foreground">
            {product.variants.length > 0 ? "Variant tanlang" : `${som(product.price)}${stockLabel(product.stock)}`}
          </p>
        </div>
        {product.variants.length === 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={product.requires_modifiers || product.stock === 0}
            onClick={() => onAdd({ product_id: product._id, name: product.name, unit_price: product.price })}
            aria-label={`${product.name}ni qo'shish`}
          >
            <Plus /> Qo&apos;shish
          </Button>
        )}
      </div>
      {product.requires_modifiers && (
        <p className="mt-1 text-xs text-muted-foreground">Majburiy qo&apos;shimcha tanlanadi: bu yerdan qo&apos;shib bo&apos;lmaydi</p>
      )}
      {!product.requires_modifiers && product.variants.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {product.variants.map((variant) => (
            <Button
              key={variant._id}
              size="xs"
              variant="outline"
              disabled={variant.stock <= 0}
              onClick={() =>
                onAdd({
                  product_id: product._id,
                  variant_id: variant._id,
                  name: product.name,
                  variant_label: variant.label,
                  unit_price: variant.price,
                })
              }
              aria-label={`${product.name} ${variant.label}ni qo'shish`}
            >
              <Plus /> {variant.label} · {som(variant.price)}
            </Button>
          ))}
        </div>
      )}
    </li>
  )
}

function TotalsSummary({
  orderTotal,
  changed,
  loading,
  preview,
  error,
}: {
  orderTotal: number
  changed: boolean
  loading: boolean
  preview: OrderEditPreview | null
  error: string | null
}) {
  const row = (label: string, before: number, after: number) =>
    before === after ? null : (
      <div className="flex justify-between text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">
          {som(before)} → {som(after)}
        </span>
      </div>
    )

  return (
    <div className="space-y-1.5 rounded-xl border bg-muted/20 p-4 text-sm" aria-live="polite" data-testid="order-edit-totals">
      {!changed && <p className="text-muted-foreground">Jami: {som(orderTotal)}. Hali o&apos;zgarish yo&apos;q.</p>}
      {changed && loading && <p className="text-muted-foreground">Hisoblanmoqda...</p>}
      {changed && !loading && preview && (
        <>
          {row("Mahsulotlar:", preview.before.subtotal, preview.after.subtotal)}
          {row("Xizmat:", preview.before.service_fee, preview.after.service_fee)}
          {row("Yetkazish:", preview.before.delivery_fee, preview.after.delivery_fee)}
          {row("Chegirma:", preview.before.discount, preview.after.discount)}
          <div className="flex items-baseline justify-between border-t pt-2 text-base font-semibold">
            <span>Yangi jami:</span>
            <span className="tabular-nums">{som(preview.after.total)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Avvalgi jami: {som(preview.before.total)}</span>
            <span
              className={`font-medium tabular-nums ${preview.difference > 0 ? "text-amber-700" : preview.difference < 0 ? "text-emerald-700" : ""}`}
            >
              Farq: {signedSom(preview.difference)}
            </span>
          </div>
          {preview.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {w}
            </p>
          ))}
          {preview.blocked_reason && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {preview.blocked_reason}
            </p>
          )}
        </>
      )}
      {changed && !loading && error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

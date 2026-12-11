import {
  addProductToDraft,
  canEditOrderItems,
  draftFromOrder,
  draftToRequest,
  isDraftChanged,
  MAX_LINE_QUANTITY,
  removedLines,
  removeLine,
  restoreLine,
  setLineQuantity,
  signedSom,
} from "./order-edit"

const items = [
  { product_id: "lavash", product_name: "Lavash", quantity: 2, unit_price: 28000 },
  { product_id: { _id: "pepsi" }, product_name: "Pepsi 1.5L", quantity: 1, unit_price: 14000 },
  {
    product_id: "pizza", product_name: "Pitsa", quantity: 1, unit_price: 60000,
    selected_modifiers: [{ name_uz: "Pishloq", quantity: 2 }],
  },
]

describe("order item draft", () => {
  const original = draftFromOrder(items)

  it("starts from the order's lines, keeping their index and price", () => {
    expect(original.map((l) => [l.source_index, l.product_id, l.quantity])).toEqual([
      [0, "lavash", 2], [1, "pepsi", 1], [2, "pizza", 1],
    ])
    expect(original[2].modifiers).toBe("Pishloq ×2")
    expect(isDraftChanged(original, original)).toBe(false)
  })

  it("remove + add = replace, sent as source_index rows plus a product_id row", () => {
    let d = removeLine(original, "old-1")
    d = addProductToDraft(d, { product_id: "fanta", name: "Fanta", unit_price: 14000 })
    expect(isDraftChanged(original, d)).toBe(true)
    expect(removedLines(original, d).map((l) => l.name)).toEqual(["Pepsi 1.5L"])
    expect(draftToRequest(d)).toEqual([
      { source_index: 0, quantity: 2 },
      { source_index: 2, quantity: 1 },
      { product_id: "fanta", quantity: 1 },
    ])
  })

  it("adding the same product again bumps its line; a line with add-ons is not merged", () => {
    let d = addProductToDraft(original, { product_id: "lavash", name: "Lavash", unit_price: 30000 })
    expect(d.find((l) => l.key === "old-0")?.quantity).toBe(3)
    d = addProductToDraft(d, { product_id: "pizza", name: "Pitsa", unit_price: 60000 })
    expect(d.filter((l) => l.product_id === "pizza")).toHaveLength(2)
    d = addProductToDraft(d, { product_id: "cola", variant_id: "v15", name: "Cola", variant_label: "1.5L", unit_price: 15000 })
    d = addProductToDraft(d, { product_id: "cola", variant_id: "v15", name: "Cola", variant_label: "1.5L", unit_price: 15000 })
    expect(draftToRequest(d).at(-1)).toEqual({ product_id: "cola", variant_id: "v15", quantity: 2 })
  })

  it("clamps quantities to 1..100 (or the order's own larger quantity)", () => {
    expect(setLineQuantity(original, "old-0", 0)[0].quantity).toBe(1)
    expect(setLineQuantity(original, "old-0", 500)[0].quantity).toBe(MAX_LINE_QUANTITY)
    const big = draftFromOrder([{ ...items[0], quantity: 150 }])
    expect(setLineQuantity(big, "old-0", 200)[0].quantity).toBe(150)
  })

  it("restores a removed line in its place with its original quantity", () => {
    const d = setLineQuantity(removeLine(original, "old-0"), "old-1", 3)
    const back = restoreLine(d, original[0])
    expect(back.map((l) => [l.key, l.quantity])).toEqual([["old-0", 2], ["old-1", 3], ["old-2", 1]])
  })

  it("venue edits until pickup, admin until delivery", () => {
    expect(canEditOrderItems("arrived_at_restaurant", "restaurant")).toBe(true)
    expect(canEditOrderItems("picked_up", "restaurant")).toBe(false)
    expect(canEditOrderItems("picked_up", "admin")).toBe(true)
    expect(canEditOrderItems("delivered", "admin")).toBe(false)
  })

  it("formats the difference with a sign", () => {
    expect(signedSom(0)).toBe("0 so'm")
    expect(signedSom(15000).startsWith("+15")).toBe(true)
    expect(signedSom(-1000).startsWith("−1")).toBe(true)
  })
})

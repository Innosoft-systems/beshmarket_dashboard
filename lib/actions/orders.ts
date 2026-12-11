"use server"

import { revalidatePath } from "next/cache"
import { getAccessToken } from "@/lib/auth/session"
import { apiRequest, ApiError } from "@/lib/api/client"
import type { EditableProductsPage, EditItemsRequestLine, OrderEditPreview } from "@/lib/order-edit"

export async function updateOrderStatusAction(id: string, status: string) {
  const token = await getAccessToken()
  if (!token) return { success: false, error: "Avtorizatsiyadan o'tilmagan" }

  try {
    await apiRequest(`/orders/${id}/status`, { method: "PATCH", body: { status }, accessToken: token })
    revalidatePath("/orders")
    revalidatePath("/restaurant/orders")
    revalidatePath("/restaurant/planshet-orders")
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

/**
 * Move the kitchen track. Separate from the delivery status on purpose: the
 * restaurant marks food ready whether or not a courier has been found yet.
 */
export async function updateKitchenStatusAction(id: string, kitchen_status: "preparing" | "ready") {
  const token = await getAccessToken()
  if (!token) return { success: false, error: "Avtorizatsiyadan o'tilmagan" }

  try {
    await apiRequest(`/orders/${id}/kitchen-status`, {
      method: "PATCH",
      body: { kitchen_status },
      accessToken: token,
    })
    revalidatePath("/orders")
    revalidatePath("/restaurant/orders")
    revalidatePath("/restaurant/planshet-orders")
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

export async function cancelOrderAction(id: string, reason: string) {
  const token = await getAccessToken()
  if (!token) return { success: false, error: "Avtorizatsiyadan o'tilmagan" }

  try {
    await apiRequest(`/orders/${id}/cancel`, { method: "POST", body: { cancel_reason: reason }, accessToken: token })
    revalidatePath("/orders")
    revalidatePath("/restaurant/orders")
    revalidatePath("/restaurant/planshet-orders")
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

export async function assignCourierAction(orderId: string, courierId: string) {
  const token = await getAccessToken()
  if (!token) return { success: false, error: "Avtorizatsiyadan o'tilmagan" }

  try {
    await apiRequest(`/orders/${orderId}/assign-courier`, { method: "PATCH", body: { courier_id: courierId }, accessToken: token })
    revalidatePath("/orders")
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

export async function assignGroupCourierAction(groupId: string, courierId: string) {
  const token = await getAccessToken()
  if (!token) return { success: false, error: "Avtorizatsiyadan o'tilmagan" }

  try {
    await apiRequest(`/orders/group/${groupId}/assign-courier`, { method: "PATCH", body: { courier_id: courierId }, accessToken: token })
    revalidatePath("/orders")
    revalidatePath(`/orders/group/${groupId}`)
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

/**
 * Buyurtma tarkibini tahrirlash oynasi uchun: shu joyning qo'shish mumkin
 * bo'lgan mahsulotlari. Qidiruv va sahifalash serverda (do'konda minglab
 * mahsulot bo'ladi).
 */
export async function loadOrderEditProductsAction(orderId: string, search: string, page: number) {
  const token = await getAccessToken()
  if (!token) return { success: false as const, error: "Avtorizatsiyadan o'tilmagan" }
  const params = new URLSearchParams({ page: String(page), limit: "20" })
  if (search.trim()) params.set("search", search.trim())
  try {
    const res = await apiRequest<EditableProductsPage>(`/orders/${orderId}/edit-products?${params}`, { accessToken: token })
    return { success: true as const, data: res.data }
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

export interface EditOrderItemsBody {
  items: EditItemsRequestLine[]
  note?: string
  expected_updated_at?: string
}

/** Saqlamasdan hisoblaydi: yangi jami, farq, ogohlantirishlar. */
export async function previewOrderItemsAction(orderId: string, body: EditOrderItemsBody) {
  const token = await getAccessToken()
  if (!token) return { success: false as const, error: "Avtorizatsiyadan o'tilmagan" }
  try {
    const res = await apiRequest<OrderEditPreview>(`/orders/${orderId}/items/preview`, {
      method: "POST",
      body,
      accessToken: token,
    })
    return { success: true as const, data: res.data }
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

export async function editOrderItemsAction(orderId: string, body: EditOrderItemsBody) {
  const token = await getAccessToken()
  if (!token) return { success: false as const, error: "Avtorizatsiyadan o'tilmagan" }
  try {
    await apiRequest(`/orders/${orderId}/items`, { method: "PATCH", body, accessToken: token })
    revalidatePath("/orders")
    revalidatePath(`/orders/${orderId}`)
    revalidatePath("/restaurant/orders")
    revalidatePath(`/restaurant/orders/${orderId}`)
    revalidatePath("/restaurant/planshet-orders")
    return { success: true as const }
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

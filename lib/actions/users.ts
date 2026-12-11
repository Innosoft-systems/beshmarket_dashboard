"use server"

import { revalidatePath } from "next/cache"
import { getAccessToken, getSessionRole } from "@/lib/auth/session"
import { apiRequest, ApiError } from "@/lib/api/client"
import { getUsers } from "@/lib/api/users"
import {
  collectAllPages,
  toExportRow,
  USERS_EXPORT_PAGE_SIZE,
  type UserExportRow,
  type UsersExportFilters,
} from "@/lib/users-export"

export async function blockUserAction(id: string) {
  const token = await getAccessToken()
  if (!token) return { success: false, error: "Avtorizatsiyadan o'tilmagan" }

  try {
    await apiRequest(`/users/${id}/block`, { method: "PATCH", accessToken: token })
    revalidatePath("/users")
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

export async function unblockUserAction(id: string) {
  const token = await getAccessToken()
  if (!token) return { success: false, error: "Avtorizatsiyadan o'tilmagan" }

  try {
    await apiRequest(`/users/${id}/unblock`, { method: "PATCH", accessToken: token })
    revalidatePath("/users")
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

export async function deleteUserAction(id: string) {
  const token = await getAccessToken()
  if (!token) return { success: false, error: "Avtorizatsiyadan o'tilmagan" }

  try {
    await apiRequest(`/users/${id}/hard`, { method: "DELETE", accessToken: token })
    revalidatePath("/users")
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: error instanceof ApiError ? error.message : "Xatolik yuz berdi" }
  }
}

/**
 * Every user matching the list's filters, for the "Excel" button. Pages through
 * GET /users server-side so the session token never reaches the browser.
 */
export async function exportUsersAction(
  filters: UsersExportFilters,
): Promise<{ success: true; data: UserExportRow[] } | { success: false; error: string }> {
  const token = await getAccessToken()
  if (!token) return { success: false, error: "Avtorizatsiyadan o'tilmagan" }
  if ((await getSessionRole()) !== "admin") return { success: false, error: "Bu amal uchun ruxsat yo'q" }

  try {
    const users = await collectAllPages(async (page) => {
      const { data } = await getUsers(
        {
          page,
          limit: USERS_EXPORT_PAGE_SIZE,
          ...(filters.search && { search: filters.search }),
          ...(filters.role && { role: filters.role }),
          ...(filters.is_blocked && { is_blocked: filters.is_blocked }),
        },
        token,
      )
      return { data: data?.data ?? [], totalPages: data?.pagination?.totalPages ?? 1 }
    })
    return { success: true, data: users.map(toExportRow) }
  } catch (error: unknown) {
    return { success: false, error: error instanceof ApiError ? error.message : "Ma'lumot yuklanmadi" }
  }
}

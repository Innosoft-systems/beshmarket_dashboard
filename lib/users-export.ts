/**
 * "Excel" export of the Foydalanuvchilar list: paging through the whole
 * filtered list and turning it into sheet rows. No "use client"/"use server":
 * the server action collects, the client builds the sheet.
 */
import type { User } from "@/types"
import { formatDate } from "@/lib/format"

/** The backend's PaginationDto caps `limit` at 200. */
export const USERS_EXPORT_PAGE_SIZE = 200

export interface UsersExportFilters {
  search?: string
  role?: string
  is_blocked?: string
}

/** Only what the sheet needs, so the server action does not ship whole user documents. */
export type UserExportRow = Pick<User, "full_name" | "phone" | "role" | "is_blocked" | "createdAt"> & {
  orders_count: number
  total_spent: number
}

export function toExportRow(u: User): UserExportRow {
  return {
    full_name: u.full_name,
    phone: u.phone,
    role: u.role,
    is_blocked: u.is_blocked,
    createdAt: u.createdAt,
    orders_count: u.order_stats?.orders_count ?? 0,
    total_spent: u.order_stats?.total_spent ?? 0,
  }
}

/**
 * Page 1..totalPages, as the orders export does. Stops early on an empty page
 * so a list that shrinks mid-export cannot loop on a stale page count.
 */
export async function collectAllPages<T>(
  fetchPage: (page: number) => Promise<{ data: T[]; totalPages: number }>,
): Promise<T[]> {
  const rows: T[] = []
  let page = 1
  let totalPages = 1
  while (page <= totalPages) {
    const res = await fetchPage(page)
    rows.push(...res.data)
    if (!res.data.length) break
    totalPages = res.totalPages
    page++
  }
  return rows
}

export const USERS_SHEET_COLS = [
  { wch: 5 }, { wch: 28 }, { wch: 16 }, { wch: 12 },
  { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 12 },
]

export function usersSheetRows(users: UserExportRow[], roleLabel: (role: string) => string) {
  return users.map((u, i) => ({
    "№": i + 1,
    "F.I.SH": u.full_name || "",
    "Telefon": u.phone,
    "Buyurtmalar": u.orders_count,
    "Jami xarid (so'm)": u.total_spent,
    "Ro'yxatdan o'tgan": formatDate(u.createdAt),
    "Rol": roleLabel(u.role),
    "Holati": u.is_blocked ? "Bloklangan" : "Faol",
  }))
}

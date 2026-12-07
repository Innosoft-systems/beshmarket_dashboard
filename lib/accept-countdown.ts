/**
 * Time a restaurant has left to accept a pending order, counted down to the
 * order's `restaurant_accept_deadline`. The server sets that deadline and
 * cancels the order when it passes, so the panel never assumes a window length
 * of its own. `null` when there is no deadline (an online order not paid yet).
 */
export function acceptCountdown(deadline: string | null | undefined, now: number) {
  if (!deadline || !now) return null
  const seconds = Math.max(0, Math.ceil((new Date(deadline).getTime() - now) / 1000))
  return {
    label: seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "vaqt tugadi",
    urgent: seconds <= 30,
  }
}

"use client"

import { useEffect, useState } from "react"
import { Clock } from "lucide-react"
import { acceptCountdown } from "@/lib/accept-countdown"

interface OrderTimerProps {
  createdAt: string
  /**
   * A pending order's restaurant_accept_deadline. When given, the timer counts
   * down to it (the server's window) instead of counting up from createdAt.
   */
  acceptDeadline?: string | null
}

export function OrderTimer({ createdAt, acceptDeadline }: OrderTimerProps) {
  const [elapsed, setElapsed] = useState("")
  const [isLate, setIsLate] = useState(false)

  useEffect(() => {
    const update = () => {
      const now = Date.now()
      const countdown = acceptCountdown(acceptDeadline, now)
      if (countdown) {
        setElapsed(`Qabul: ${countdown.label}`)
        setIsLate(countdown.urgent)
        return
      }

      // Qurilma soati serverdan orqada bo'lsa, ayirma manfiy chiqib "-1:-25" ko'rinardi.
      const diff = Math.max(0, now - new Date(createdAt).getTime())
      const minutes = Math.floor(diff / 60000)
      const seconds = Math.floor((diff % 60000) / 1000)

      if (minutes >= 60) {
        const hours = Math.floor(minutes / 60)
        setElapsed(`${hours}s ${minutes % 60}d`)
      } else {
        setElapsed(`${minutes}:${seconds.toString().padStart(2, "0")}`)
      }

      setIsLate(minutes >= 5)
    }

    update()
    const interval = setInterval(update, 1000)
    return () => clearInterval(interval)
  }, [createdAt, acceptDeadline])

  return (
    <div className={`flex items-center gap-1 text-sm font-medium ${isLate ? "text-red-600" : "text-amber-600"}`}>
      <Clock className="h-4 w-4" />
      <span>{elapsed}</span>
    </div>
  )
}

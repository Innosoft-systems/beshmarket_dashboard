import { monthLabel, som } from "@/lib/format"

/** One period of a venue's delivered orders, as GET /orders/stats/venues/:id returns it. */
export interface TurnoverBucket {
  gmv: number
  subtotal: number
  commission: number
  orders: number
  restaurant_earnings: number
  avg_check: number
}

export interface TurnoverData {
  all_time: TurnoverBucket
  last_30: TurnoverBucket
  monthly: (TurnoverBucket & { period: string })[]
}

function Tile({ label, bucket }: { label: string; bucket: TurnoverBucket }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{som(bucket.gmv)}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {bucket.orders} ta buyurtma · mahsulotlar {som(bucket.subtotal)} · komissiya{" "}
        {som(bucket.commission)}
      </p>
    </div>
  )
}

/**
 * A venue's raw turnover: all-time, the last 30 days and month by month.
 * Delivered orders only, before commission, so a venue no commission has been
 * taken from yet still shows what it sold.
 */
export function RestaurantTurnoverPanel({ data }: { data: TurnoverData }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Tile label="Aylanma (butun davr)" bucket={data.all_time} />
        <Tile label="Aylanma (oxirgi 30 kun)" bucket={data.last_30} />
      </div>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="border-b px-5 py-4">
          <h2 className="text-sm font-semibold">Oylar kesimida</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Yetkazilgan buyurtmalar. Aylanma — mijozlar to&apos;lagan, mahsulotlar summasi —
            komissiya hisoblanadigan asos.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-5 py-2.5 font-medium">Oy</th>
                <th className="px-5 py-2.5 text-right font-medium">Buyurtma</th>
                <th className="px-5 py-2.5 text-right font-medium">Aylanma</th>
                <th className="px-5 py-2.5 text-right font-medium">Mahsulotlar summasi</th>
                <th className="px-5 py-2.5 text-right font-medium">Komissiya</th>
                <th className="px-5 py-2.5 text-right font-medium">Joy daromadi</th>
                <th className="px-5 py-2.5 text-right font-medium">O&apos;rtacha chek</th>
              </tr>
            </thead>
            <tbody>
              {data.monthly.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                    Yetkazilgan buyurtmalar yo&apos;q
                  </td>
                </tr>
              ) : (
                data.monthly.map(row => (
                  <tr key={row.period} className="border-b last:border-0">
                    <td className="whitespace-nowrap px-5 py-2.5">{monthLabel(row.period)}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{row.orders}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{som(row.gmv)}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{som(row.subtotal)}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-muted-foreground">
                      {som(row.commission)}
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums">
                      {som(row.restaurant_earnings)}
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-muted-foreground">
                      {som(row.avg_check)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {data.monthly.length > 0 && (
              <tfoot>
                <tr className="border-t bg-muted/40 font-semibold">
                  <td className="px-5 py-2.5">Jami</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{data.all_time.orders}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{som(data.all_time.gmv)}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">
                    {som(data.all_time.subtotal)}
                  </td>
                  <td className="px-5 py-2.5 text-right tabular-nums">
                    {som(data.all_time.commission)}
                  </td>
                  <td className="px-5 py-2.5 text-right tabular-nums">
                    {som(data.all_time.restaurant_earnings)}
                  </td>
                  <td className="px-5 py-2.5 text-right tabular-nums">
                    {som(data.all_time.avg_check)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  )
}

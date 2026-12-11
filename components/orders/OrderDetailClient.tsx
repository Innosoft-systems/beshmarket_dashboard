"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  ArrowLeft,
  MapPin,
  Phone,
  User,
  Store,
  Truck,
  Package,
  Clock,
  Printer,
  PencilLine,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ORDER_STATUSES } from "@/types";
import {
  updateOrderStatusAction,
  updateKitchenStatusAction,
  cancelOrderAction,
  assignCourierAction,
} from "@/lib/actions/orders";
import { OrderTimer } from "@/components/orders/OrderTimer";
import { OrderReceiptDialog } from "@/components/orders/OrderReceipt";
import { kitchenStateOf, kitchenWording, venueTypeOf, type VenueType } from "@/lib/order-wording";
import { resolveBackHref } from "@/lib/order-period";
import { isSafeInternalUrl } from "@/lib/utils/safe-url";
import { stopOrderAlarm } from "@/lib/order-alarm";
import { canEditOrderItems } from "@/lib/order-edit";
import { EditOrderItemsDialog } from "@/components/orders/EditOrderItemsDialog";

// Admin uchun ruxsat etilgan status o'tishlari
const ADMIN_TRANSITIONS: Record<string, { value: string; label: string }[]> = {
  pending: [
    // The admin can confirm on the restaurant's behalf (e.g. the venue is not
    // watching its panel). Same endpoint as the restaurant: courier dispatch
    // starts the moment this is pressed.
    { value: "accepted", label: "Qabul qilish" },
    { value: "rejected", label: "Rad etish" },
  ],
  // "Tayyor" is deliberately absent — that is the kitchen track now, and it has
  // its own button that stays live for the whole delivery.
  accepted: [{ value: "assigned", label: "Kuryer tayinlash" }],
  assigned: [
    { value: "on_the_way_to_restaurant", label: "Restoranga ketmoqda" },
  ],
  // Mirrors STATUS_TRANSITIONS in server/src/modules/orders/orders.service.ts.
  // `arrived_at_restaurant` is not skippable: the server rejects
  // on_the_way_to_restaurant → picked_up.
  on_the_way_to_restaurant: [
    { value: "arrived_at_restaurant", label: "Restoranga yetib keldi" },
  ],
  arrived_at_restaurant: [{ value: "picked_up", label: "Olindi" }],
  picked_up: [{ value: "arrived_at_customer", label: "Manzilga yetdi" }],
  arrived_at_customer: [{ value: "delivered", label: "Yetkazildi" }],
  ready: [{ value: "on_way", label: "Yo'lga chiqdi" }],
  on_way: [{ value: "delivered", label: "Yetkazildi" }],
  delivered: [],
  rejected: [],
  cancelled: [],
};

function StatusBadge({ status }: { status: string }) {
  const s = ORDER_STATUSES.find((o) => o.value === status);
  return (
    <Badge variant="outline" className={s?.color || ""}>
      {s?.label || status}
    </Badge>
  );
}

/** Where the order is in the kitchen — or on the shop floor. */
function KitchenBadge({ status, venueType }: { status: string; venueType: VenueType }) {
  const words = kitchenWording(venueType);
  const map: Record<string, { label: string; className: string }> = {
    pending: { label: words.idleBadge, className: "bg-muted text-muted-foreground" },
    preparing: { label: words.preparingBadge, className: "bg-amber-100 text-amber-800" },
    ready: { label: words.readyBadge, className: "bg-emerald-100 text-emerald-800" },
  };
  const s = map[status] ?? map.pending;
  return (
    <span className={`rounded-md px-2 py-1 text-xs font-medium mr-1 ${s.className}`}>
      {s.label}
    </span>
  );
}

/**
 * Time the restaurant has left to confirm. The server is the authority — this
 * only mirrors its deadline, and refreshes once it lapses so the page picks up
 * the automatic cancellation.
 */
function AcceptCountdown({
  deadline,
  onExpire,
}: {
  deadline: string;
  onExpire: () => void;
}) {
  const target = new Date(deadline).getTime();
  const [msLeft, setMsLeft] = useState(() => target - Date.now());

  useEffect(() => {
    const tick = setInterval(() => setMsLeft(target - Date.now()), 1000);
    return () => clearInterval(tick);
  }, [target]);

  const expired = msLeft <= 0;

  useEffect(() => {
    if (!expired) return;
    // Give the server's sweep a moment to land before re-reading the order.
    const t = setTimeout(onExpire, 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expired]);

  if (expired) {
    return (
      <span className="text-sm font-medium text-destructive">
        Vaqt tugadi — bekor qilinmoqda…
      </span>
    );
  }

  const total = Math.ceil(msLeft / 1000);
  const label = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;

  return (
    <span
      className={`text-sm font-medium tabular-nums mr-1 ${
        total <= 30 ? "text-destructive" : "text-muted-foreground"
      }`}
    >
      Qabul qilish uchun: {label}
    </span>
  );
}

function InfoCard({
  icon: Icon,
  title,
  children,
}: {
  icon: any;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border bg-background p-4 space-y-3">
      <h3 className="font-medium flex items-center gap-2 text-sm">
        <Icon className="h-4 w-4 text-muted-foreground" />
        {title}
      </h3>
      {children}
    </div>
  );
}

interface Props {
  order: any;
  couriers?: any[];
  scope?: "admin" | "restaurant";
}

export function OrderDetailClient({
  order,
  couriers = [],
  scope = "admin",
}: Props) {
  const router = useRouter();
  const from = useSearchParams().get("from");
  const [isPending, startTransition] = useTransition();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState<{
    value: string;
    label: string;
  } | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [selectedCourier, setSelectedCourier] = useState("");
  const [assigningCourier, setAssigningCourier] = useState(false);
  const [kitchenLoading, setKitchenLoading] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [editItemsOpen, setEditItemsOpen] = useState(false);

  // Opening the order is what its alarm was asking for. Other orders ring on.
  useEffect(() => {
    if (scope === "restaurant") stopOrderAlarm(order._id);
  }, [scope, order._id]);

  const restaurantTransitions: Record<
    string,
    { value: string; label: string }[]
  > = {
    pending: [
      // No courier is dispatched until this is pressed. The server cancels the
      // order automatically if the window in restaurant_accept_deadline lapses.
      { value: "accepted", label: "Qabul qilish" },
      { value: "rejected", label: "Rad etish" },
    ],
  };
  const available =
    scope === "restaurant"
      ? restaurantTransitions[order.status] || []
      : ADMIN_TRANSITIONS[order.status] || [];
  const canCancel =
    !["delivered", "rejected", "cancelled"].includes(order.status) &&
    !(scope === "restaurant" && order.status === "pending");

  // The kitchen track is independent of the courier: "Tayyor" stays available
  // from the moment the order is accepted until the food is marked ready, no
  // matter how far along the delivery is.
  const orderLive = !["pending", "delivered", "rejected", "cancelled"].includes(
    order.status,
  );
  const kitchenStatus = kitchenStateOf(order);
  const canMarkReady = orderLive && kitchenStatus !== "ready";
  const venueType = venueTypeOf(order.restaurant_id);
  const words = kitchenWording(venueType);
  // Venue: until the courier picks the order up. Admin: until delivered.
  const canEditItems = canEditOrderItems(order.status, scope);

  const CONFIRM_STATUSES = ["rejected", "delivered"];

  const handleStatusClick = (s: { value: string; label: string }) => {
    if (CONFIRM_STATUSES.includes(s.value)) {
      setConfirmStatus(s);
    } else {
      changeStatus(s.value);
    }
  };

  const changeStatus = async (status: string) => {
    const result = await updateOrderStatusAction(order._id, status);
    if (result.success) {
      toast.success("Status yangilandi");
      startTransition(() => router.refresh());
    } else toast.error(result.error || "Xatolik");
  };

  const confirmChangeStatus = async () => {
    if (!confirmStatus) return;
    setStatusLoading(true);
    await changeStatus(confirmStatus.value);
    setStatusLoading(false);
    setConfirmStatus(null);
  };

  const markReady = async () => {
    setKitchenLoading(true);
    const result = await updateKitchenStatusAction(order._id, "ready");
    setKitchenLoading(false);
    if (result.success) {
      toast.success(words.readyToast);
      startTransition(() => router.refresh());
    } else toast.error(result.error || "Xatolik");
  };

  const handleAssignCourier = async () => {
    if (!selectedCourier) return;
    setAssigningCourier(true);
    const result = await assignCourierAction(order._id, selectedCourier);
    setAssigningCourier(false);
    if (result.success) {
      toast.success("Kuryer tayinlandi");
      startTransition(() => router.refresh());
    } else toast.error(result.error || "Xatolik");
  };

  const address = order.address_id;
  const fullAddress =
    address?.full_address || address?.address || address?.street || "—";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start gap-4">
        <Button
          variant="outline"
          onClick={() => {
            const fallback =
              scope === "restaurant" ? "/restaurant/orders" : "/orders";
            router.push(
              isSafeInternalUrl(from ?? undefined)
                ? resolveBackHref(from, fallback, scope)
                : fallback,
            );
          }}
        >
          <ArrowLeft className="h-5 w-5" /> Orqaga
        </Button>
        <div className="flex-1 space-y-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-semibold">{order.order_number}</h1>
            <StatusBadge status={order.status} />
            {/* A pending order with a deadline shows AcceptCountdown below instead. */}
            {(order.status === "accepted" ||
              (order.status === "pending" && !order.restaurant_accept_deadline)) && (
              <OrderTimer createdAt={order.createdAt} />
            )}
            <span className="text-sm text-muted-foreground">
              {new Date(order.createdAt).toLocaleString("uz")}
              {order.completed_at &&
                ` · Yetkazildi: ${new Date(order.completed_at).toLocaleString("uz")}`}
            </span>
          </div>
        </div>
        <Button variant="outline" onClick={() => setReceiptOpen(true)}>
          <Printer className="h-4 w-4" /> Chek
        </Button>
      </div>

      <OrderReceiptDialog
        order={order}
        open={receiptOpen}
        onOpenChange={setReceiptOpen}
      />

      {canEditItems && (
        <EditOrderItemsDialog
          order={order}
          open={editItemsOpen}
          onOpenChange={setEditItemsOpen}
          onSaved={() => startTransition(() => router.refresh())}
        />
      )}

      {/* Actions */}
      {(available.length > 0 || canCancel || canMarkReady) && (
        <div className="flex flex-wrap items-center gap-2 p-4 rounded-xl border bg-muted/30">
          {order.status === "pending" && order.restaurant_accept_deadline && (
            <AcceptCountdown
              deadline={order.restaurant_accept_deadline}
              onExpire={() => router.refresh()}
            />
          )}
          {orderLive && <KitchenBadge status={kitchenStatus} venueType={venueType} />}
          {canMarkReady && (
            <Button size="sm" onClick={markReady} disabled={kitchenLoading || isPending}>
              {words.readyAction}
            </Button>
          )}
          {available.map((s) => (
            <Button
              key={s.value}
              size="sm"
              onClick={() => handleStatusClick(s)}
              disabled={isPending}
            >
              {s.label}
            </Button>
          ))}
          {canCancel && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => setCancelOpen(true)}
              disabled={isPending}
            >
              Bekor qilish
            </Button>
          )}
        </div>
      )}

      {/* Info grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoCard icon={User} title="Mijoz">
          <p className="font-medium">
            {order.client_id?.full_name || "Noma'lum"}
          </p>
          <p className="text-sm text-muted-foreground flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5" />
            {order.client_id?.phone || "—"}
          </p>
        </InfoCard>

        <InfoCard icon={Store} title="Restoran">
          <p className="font-medium">{order.restaurant_id?.name || "—"}</p>
          {order.restaurant_id?.phone && (
            <p className="text-sm text-muted-foreground flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5" />
              {order.restaurant_id.phone}
            </p>
          )}
        </InfoCard>

        <InfoCard icon={MapPin} title="Yetkazish manzili">
          <p className="text-sm font-medium">{fullAddress}</p>
          {address?.district && (
            <p className="text-xs text-muted-foreground">{address.district}</p>
          )}
          {address?.entrance && (
            <p className="text-xs text-muted-foreground">
              Kirish: {address.entrance}
              {address.floor ? `, Qavat: ${address.floor}` : ""}
              {address.apartment ? `, Xonadon: ${address.apartment}` : ""}
            </p>
          )}
          {address?.comment && (
            <p className="text-xs text-muted-foreground italic">
              {address.comment}
            </p>
          )}
        </InfoCard>

        <InfoCard icon={Truck} title="Kuryer">
          {order.courier_id && (
            <div className="space-y-1 mb-2">
              <p className="font-medium">
                {order.courier_id?.user_id?.full_name || "Tayinlangan"}
              </p>
              {order.courier_id?.user_id?.phone && (
                <p className="text-sm text-muted-foreground flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" />
                  {order.courier_id.user_id.phone}
                </p>
              )}
              {order.estimated_delivery_time && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  ETA: {order.estimated_delivery_time} daqiqa
                </p>
              )}
            </div>
          )}
          {!order.courier_id && (
            <p className="text-sm text-muted-foreground mb-2">Tayinlanmagan</p>
          )}
          {scope === "admin" && !["delivered", "rejected", "cancelled"].includes(order.status) && (
            <div className="flex gap-2">
              <Select
                value={selectedCourier}
                onValueChange={(v) => setSelectedCourier(v ?? "")}
              >
                <SelectTrigger className="flex-1 h-9">
                  <SelectValue>
                    {couriers.find((c) => c._id === selectedCourier)
                      ?.full_name || (order.courier_id ? "Boshqa kuryer..." : "Kuryer tanlang...")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {couriers.length === 0 && (
                    <SelectItem value="" disabled>Aktiv kuryer yo'q</SelectItem>
                  )}
                  {couriers.map((c) => (
                    <SelectItem key={c._id} value={c._id}>
                      {c.full_name || c.phone} · {c.distance_km != null ? `${c.distance_km} km` : c.status}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                disabled={!selectedCourier || assigningCourier}
                onClick={handleAssignCourier}
              >
                {order.courier_id ? "O'zgartirish" : "Tayinlash"}
              </Button>
            </div>
          )}
        </InfoCard>
      </div>

      {/* Izohlar */}
      {(order.courier_note || order.restaurant_note) && (
        <div className="rounded-xl border bg-background p-4 space-y-2">
          <h3 className="font-medium text-sm">Izohlar</h3>
          {order.restaurant_note && (
            <p className="text-sm">
              <span className="text-muted-foreground">Restoran: </span>
              {order.restaurant_note}
            </p>
          )}
          {order.courier_note && (
            <p className="text-sm">
              <span className="text-muted-foreground">Kuryer: </span>
              {order.courier_note}
            </p>
          )}
        </div>
      )}

      {/* Mahsulotlar */}
      <div className="rounded-xl border overflow-hidden">
        <div className="p-4 border-b flex items-center gap-2">
          <Package className="h-4 w-4 text-muted-foreground" />
          <h3 className="font-medium text-sm flex-1">
            Mahsulotlar ({order.items?.length || 0} ta)
          </h3>
          {canEditItems && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditItemsOpen(true)}
              disabled={isPending}
            >
              <PencilLine className="h-4 w-4" /> Tarkibni o&apos;zgartirish
            </Button>
          )}
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/30">
              <th className="h-10 px-4 text-left font-medium">Nomi</th>
              <th className="h-10 px-4 text-center font-medium">Soni</th>
              <th className="h-10 px-4 text-right font-medium">Narxi</th>
              <th className="h-10 px-4 text-right font-medium">Jami</th>
            </tr>
          </thead>
          <tbody>
            {order.items?.map((item: any, i: number) => (
              <tr key={i} className="border-b last:border-0">
                <td className="px-4 py-3">
                  {item.product_name}
                  {item.variant_label && (
                    <span className="text-muted-foreground"> ({item.variant_label})</span>
                  )}
                </td>
                <td className="px-4 py-3 text-center">{item.quantity}</td>
                <td className="px-4 py-3 text-right">
                  {item.unit_price?.toLocaleString()} so'm
                </td>
                <td className="px-4 py-3 text-right font-medium">
                  {item.line_total?.toLocaleString()} so'm
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="p-4 border-t space-y-1.5 text-sm bg-muted/10">
          <div className="flex justify-between text-muted-foreground">
            <span>Mahsulotlar:</span>
            <span>{order.subtotal?.toLocaleString()} so'm</span>
          </div>
          {order.delivery_fee > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>Yetkazish:</span>
              <span>{order.delivery_fee?.toLocaleString()} so'm</span>
            </div>
          )}
          {order.service_fee > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>Xizmat:</span>
              <span>{order.service_fee?.toLocaleString()} so'm</span>
            </div>
          )}
          {order.discount > 0 && (
            <div className="flex justify-between text-green-600">
              <span>Chegirma:</span>
              <span>-{order.discount?.toLocaleString()} so'm</span>
            </div>
          )}
          <div className="flex justify-between font-semibold text-base pt-2 border-t">
            <span>Jami:</span>
            <span>{order.total?.toLocaleString()} so'm</span>
          </div>
          {order.status === "delivered" && order.courier_id && (
            <div className="pt-2 border-t space-y-1.5">
              <div className="font-medium">Kuryerdan ushlangan</div>
              <div className="flex justify-between text-muted-foreground">
                <span>Komissiya ({order.courier_commission_rate ?? 0}%):</span>
                <span>{(order.courier_commission_amount ?? 0).toLocaleString()} so'm</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Servis haqi:</span>
                <span>{(order.courier_service_fee_charged ?? 0).toLocaleString()} so'm</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Kuryer balansiga ta'siri:</span>
                <span>{(order.courier_balance_delta ?? 0).toLocaleString()} so'm</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Status tarixi */}
      {order.status_history?.length > 0 && (
        <div className="rounded-xl border bg-background p-4 space-y-3">
          <h3 className="font-medium text-sm">Status tarixi</h3>
          <div className="space-y-2">
            {[...order.status_history]
              .reverse()
              .map((entry: any, i: number) => (
                <div key={i} className="flex items-center gap-3 text-sm">
                  <StatusBadge status={entry.status} />
                  <span className="text-muted-foreground text-xs">
                    {new Date(entry.created_at).toLocaleString("uz")}
                  </span>
                  {entry.note && (
                    <span className="text-muted-foreground text-xs">
                      — {entry.note}
                    </span>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Status transition confirm */}
      <ConfirmDialog
        open={!!confirmStatus}
        onOpenChange={(open) => {
          if (!open) setConfirmStatus(null);
        }}
        title={`Buyurtma statusini o'zgartirish`}
        description={`Buyurtmani "${confirmStatus?.label}" holatiga o'tkazmoqchimisiz?`}
        confirmLabel={confirmStatus?.label || "Tasdiqlash"}
        loading={statusLoading}
        onConfirm={confirmChangeStatus}
      />

      {/* Cancel confirm */}
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Buyurtmani bekor qilish"
        description="Bu buyurtmani bekor qilishni xohlaysizmi?"
        confirmLabel="Bekor qilish"
        variant="destructive"
        loading={cancelLoading}
        onConfirm={async () => {
          setCancelLoading(true);
          const result = await cancelOrderAction(
            order._id,
            scope === "restaurant"
              ? "Restoran tomonidan bekor qilindi"
              : "Admin tomonidan bekor qilindi",
          );
          setCancelLoading(false);
          setCancelOpen(false);
          if (result.success) {
            toast.success("Buyurtma bekor qilindi");
            startTransition(() => router.refresh());
          } else toast.error(result.error || "Xatolik");
        }}
      />
    </div>
  );
}

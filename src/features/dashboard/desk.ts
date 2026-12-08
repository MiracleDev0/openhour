import "server-only";
// Walk-ins and phone bookings, added by the owner or staff from the dashboard.
// The same hours, time off and clash rules apply as online; the only
// differences are that there's no notice period (they may be standing at the
// counter) and the time that has just started still counts.
import type { PlainDate } from "@/core/time";
import {
  getAvailability,
  type BookableService,
  type BookingBusiness,
} from "@/features/booking/queries";

export function deskAvailability({
  biz,
  svc,
  staffId,
  from,
  days,
}: {
  biz: BookingBusiness;
  svc: BookableService;
  staffId: string;
  from: PlainDate;
  days: number;
}) {
  return getAvailability({
    biz: { ...biz, minNoticeMin: 0 },
    svc,
    staffId,
    from,
    days,
    // A 10:00 slot can still be booked at 10:05 for someone who just walked in.
    now: new Date(Date.now() - biz.slotIntervalMin * 60_000),
  });
}

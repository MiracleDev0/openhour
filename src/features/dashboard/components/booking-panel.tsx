import type { BusinessContext } from "@/server/authz";
import { getBookingDetail } from "../queries";
import { can } from "@/core/permissions";
import { BookingDetailView } from "./booking-detail";
import { BookingSheet } from "./booking-sheet";

/**
 * The side panel for `?booking=` on any dashboard page. Shows nothing if the
 * booking isn't this business's, or (for staff) isn't theirs.
 */
export async function BookingPanel({
  ctx,
  bookingId,
  staffId,
  zone,
  closeHref,
}: {
  ctx: BusinessContext;
  bookingId: string | undefined;
  /** Set for staff. */
  staffId: string | undefined;
  zone: string;
  closeHref: string;
}) {
  if (!bookingId || staffId === "none") return null;
  const detail = await getBookingDetail({
    businessId: ctx.businessId,
    bookingId,
    staffId,
  });
  if (!detail) return null;
  return (
    <BookingSheet closeHref={closeHref} title={detail.customerName}>
      <BookingDetailView
        b={detail}
        zone={zone}
        seesAll={can(ctx.role, "bookings.all")}
      />
    </BookingSheet>
  );
}

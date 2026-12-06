"use client";

import { Button } from "@/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/ui/dialog";
import { Field } from "@/ui/input";
import { Select } from "@/ui/select";

export function DialogDemo() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">Cancel a booking…</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Cancel Tola&apos;s 10:30 booking?</DialogTitle>
        <DialogDescription>
          The ₦5,000 deposit will be refunded, because this is more than 24
          hours before the appointment.
        </DialogDescription>
        <Field label="Reason" className="mt-4">
          {(p) => (
            <Select {...p} defaultValue="customer">
              <option value="customer">Customer asked to cancel</option>
              <option value="staff">Stylist unavailable</option>
              <option value="other">Something else</option>
            </Select>
          )}
        </Field>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Keep booking</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button variant="destructive">Cancel and refund</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

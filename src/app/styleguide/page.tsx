import type { Metadata } from "next";
import { formatNaira } from "@/core/money";
import { Button } from "@/ui/button";
import { Field, Input } from "@/ui/input";
import { Select } from "@/ui/select";
import { StatusTag, type Status } from "@/ui/status";
import { TBody, TD, TH, THead, TR, Table } from "@/ui/table";
import { Wordmark } from "@/ui/wordmark";
import { DialogDemo } from "./dialog-demo";

export const metadata: Metadata = {
  title: "Styleguide",
  robots: { index: false },
};

const colours = [
  ["Paper", "bg-paper", "#F7F5F0"],
  ["Surface", "bg-surface", "#FFFFFF"],
  ["Ink", "bg-ink", "#1C1B18"],
  ["Ink 2", "bg-ink-2", "#57544C"],
  ["Ink 3", "bg-ink-3", "#8A867C"],
  ["Rule", "bg-rule", "#E2DDD2"],
  ["Rule 2", "bg-rule-2", "#EDE9E1"],
  ["Ledger", "bg-ledger", "#1F4D3A"],
  ["Ledger tint", "bg-ledger-tint", "#E6EEE9"],
  ["Held", "bg-held", "#8F530A"],
  ["Held tint", "bg-held-tint", "#F6ECDD"],
  ["Clay", "bg-clay", "#9E3B2D"],
  ["Clay tint", "bg-clay-tint", "#F5E3E0"],
] as const;

const rows: {
  time: string;
  customer: string;
  service: string;
  kobo: number;
  status: Status;
}[] = [
  {
    time: "09:00",
    customer: "Adaeze Okafor",
    service: "Silk press",
    kobo: 25_000_00,
    status: "confirmed",
  },
  {
    time: "10:30",
    customer: "Tola Bakare",
    service: "Knotless braids, medium",
    kobo: 45_000_00,
    status: "held",
  },
  {
    time: "13:00",
    customer: "Kemi Adeyemi",
    service: "Wash and style",
    kobo: 12_500_00,
    status: "completed",
  },
  {
    time: "15:00",
    customer: "Ngozi Eze",
    service: "Cornrows",
    kobo: 15_000_00,
    status: "no_show",
  },
  {
    time: "16:30",
    customer: "Funmi Lawal",
    service: "Trim",
    kobo: 8_000_00,
    status: "cancelled",
  },
];

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-rule py-10">
      <h2 className="mb-6 text-xs font-medium text-ink-2">{title}</h2>
      {children}
    </section>
  );
}

export default function StyleguidePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 sm:px-6">
      <header className="flex h-16 items-center justify-between">
        <Wordmark />
        <span className="text-xs text-ink-2">Design system</span>
      </header>

      <h1 className="pt-6 pb-10 font-display text-display-lg">Paper and ink</h1>

      <Section title="Colour">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {colours.map(([name, cls, hex]) => (
            <li key={name}>
              <div className={`h-14 rounded-sm border border-rule ${cls}`} />
              <p className="mt-2 text-xs font-medium">{name}</p>
              <p className="font-mono text-xs text-ink-2">{hex}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Type">
        <div className="space-y-4">
          <p className="font-display text-display-lg">
            Ìfẹ́ Hair Studio · Ọlá &amp; Ṣadé
          </p>
          <p className="font-display text-display">Tuesday 8 December</p>
          <p className="text-base">
            You&apos;re booked with Tola on Friday at 10:30.
          </p>
          <p className="text-sm text-ink-2">
            Customers can cancel for free up to 24 hours before.
          </p>
          <p className="text-xs text-ink-2">
            13px meta · Times in Lagos time (WAT)
          </p>
          <p className="font-mono text-sm tabular">
            OH-7Q2K-91 · 10:00–10:45 · {formatNaira(212_500_00)}
          </p>
        </div>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button>Continue</Button>
          <Button variant="secondary">Reschedule</Button>
          <Button variant="ghost">Keep booking</Button>
          <Button variant="destructive">Cancel booking</Button>
          <Button variant="link">View history</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Pay ₦5,000 deposit</Button>
        </div>
      </Section>

      <Section title="Inputs">
        <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
          <Field label="Full name">
            {(p) => (
              <Input {...p} placeholder="Tola Bakare" autoComplete="off" />
            )}
          </Field>
          <Field label="Phone" hint="We'll only text about this booking.">
            {(p) => (
              <Input
                {...p}
                inputMode="tel"
                placeholder="0803 123 4567"
                autoComplete="off"
              />
            )}
          </Field>
          <Field
            label="Email"
            error="Enter an email address like name@example.com"
          >
            {(p) => <Input {...p} defaultValue="tola@" autoComplete="off" />}
          </Field>
          <Field label="Duration">
            {(p) => (
              <Select {...p} defaultValue="45">
                <option value="30">30 minutes</option>
                <option value="45">45 minutes</option>
                <option value="60">1 hour</option>
                <option value="90">1 hour 30 minutes</option>
              </Select>
            )}
          </Field>
          <Field label="Disabled">
            {(p) => <Input {...p} disabled defaultValue="Africa/Lagos" />}
          </Field>
        </div>
      </Section>

      <Section title="Status">
        <div className="flex flex-wrap gap-2">
          {(
            [
              "confirmed",
              "held",
              "completed",
              "no_show",
              "cancelled",
              "expired",
            ] as const
          ).map((s) => (
            <StatusTag key={s} status={s} />
          ))}
        </div>
      </Section>

      <Section title="Table">
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH className="w-20">Time</TH>
              <TH>Customer</TH>
              <TH className="hidden sm:table-cell">Service</TH>
              <TH className="text-right">Price</TH>
              <TH className="w-28">Status</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.time}>
                <TD className="font-mono tabular">{r.time}</TD>
                <TD className="font-medium">{r.customer}</TD>
                <TD className="hidden text-ink-2 sm:table-cell">{r.service}</TD>
                <TD className="text-right tabular">{formatNaira(r.kobo)}</TD>
                <TD>
                  <StatusTag status={r.status} />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Section>

      <Section title="Dialog">
        <DialogDemo />
      </Section>
    </div>
  );
}

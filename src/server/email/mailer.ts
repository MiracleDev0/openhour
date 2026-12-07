import "server-only";
// Sends email through Gmail with an App Password (docs/plan.md §5). Behind
// the Mailer type, so tests use a fake and swapping providers stays here.
import nodemailer, { type Transporter } from "nodemailer";

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Shown as the sender's name; the address is always our Gmail account. */
  fromName: string;
  replyTo?: string;
  attachments?: { filename: string; content: string; contentType: string }[];
};

export type Mailer = {
  send(email: Email): Promise<{ sent: boolean }>;
};

let transport: Transporter | null = null;

function gmail() {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) return null;
  transport ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
  return { transport, user };
}

/** Names can't break out of the From header. */
const quoted = (name: string) => `"${name.replace(/["\\\r\n]/g, "")}"`;

export const mailer: Mailer = {
  async send(email) {
    const g = gmail();
    if (!g) {
      // CI and local setups without Gmail: note it and move on.
      console.info("email skipped (Gmail isn't set up)", {
        subject: email.subject,
      });
      return { sent: false };
    }
    await g.transport.sendMail({
      from: `${quoted(email.fromName)} <${g.user}>`,
      to: email.to,
      replyTo: email.replyTo,
      subject: email.subject,
      html: email.html,
      text: email.text,
      attachments: email.attachments,
    });
    return { sent: true };
  },
};

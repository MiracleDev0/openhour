import "server-only";
// Everything Inngest runs, served from /api/inngest.
import { db } from "../db";
import { mailer } from "../email/mailer";
import { expireHold } from "./expire-hold";
import { notificationFunctions } from "./notifications";
import { refundDeposit } from "./refunds";

export const functions = [
  expireHold,
  refundDeposit,
  ...notificationFunctions({ db, mailer }),
];

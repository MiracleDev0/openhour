import QRCode from "qrcode";
import { getBusinessContext } from "@/server/authz";
import { baseURL } from "@/server/auth";

/**
 * A QR code for the business's booking link, as a PNG big enough to print
 * on a flyer or a sign at the counter. ?download=1 saves it as a file.
 */
export async function GET(request: Request) {
  const ctx = await getBusinessContext();
  if (!ctx || !("businessId" in ctx))
    return new Response("Sign in to get your QR code.", { status: 401 });

  const link = new URL(`/${ctx.slug}`, baseURL).toString();
  const png = await QRCode.toBuffer(link, {
    type: "png",
    width: 1024,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#1c1b18", light: "#ffffff" },
  });

  const download = new URL(request.url).searchParams.has("download");
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      // It changes when the link does; the page asks for it by link.
      "Cache-Control": "private, max-age=0, must-revalidate",
      ...(download && {
        "Content-Disposition": `attachment; filename="${ctx.slug}-booking-qr.png"`,
      }),
    },
  });
}

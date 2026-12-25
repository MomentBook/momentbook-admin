import "server-only";

import { encode } from "uqr";

/** A QR code as one SVG path of unit squares on a `size` × `size` grid. */
export type QrCode = { size: number; path: string };

/** Drawn here, so the secret it carries reaches no other service (ADR 0017). */
export function buildQrCode(text: string): QrCode {
  // Four empty modules around it: scanners need that quiet zone.
  const { data, size } = encode(text, { ecc: "M", border: 4 });
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");

  return { size, path };
}

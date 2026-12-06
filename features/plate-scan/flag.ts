// Off switch for the plate scanner. Set NEXT_PUBLIC_PLATE_SCAN=1 in Vercel to
// show Scan plate; it's read at build time, so changing it needs a redeploy.
export const plateScanEnabled = process.env.NEXT_PUBLIC_PLATE_SCAN === "1";

export function extendedScanTabEnabled(hall: string, tab: string) {
  if (hall !== "blc" && hall !== "levering") return false;
  if (hall === "blc" && tab === "blc-drinks" && process.env.PLATE_SCAN_BLC_DRINKS !== "1") return false;
  return (process.env.PLATE_SCAN_TABS ?? "").split(",").some((scope) => scope.trim() === `${hall}/${tab}`);
}

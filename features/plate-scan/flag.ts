// Off switch for the plate scanner. Set NEXT_PUBLIC_PLATE_SCAN=1 in Vercel to
// show Scan plate; it's read at build time, so changing it needs a redeploy.
export const plateScanEnabled = process.env.NEXT_PUBLIC_PLATE_SCAN === "1";

export function isExtendedScanHall(hall: string): hall is "blc" | "levering" | "stuce" {
  return hall === "blc" || hall === "levering" || hall === "stuce";
}

/**
 * Student Center stalls the scanner leaves out: the database's scan tables only
 * accept the stalls listed in migration 20261206032841_student_center_plate_scan.
 * Adding one needs a new migration that extends those lists.
 */
export const UNSCANNED_STUCE_TABS = new Set(["bsc-bento-sushi", "bsc-koshary", "bsc-kitsch", "bsc-any-day-now"]);

export function extendedScanTabEnabled(hall: string, tab: string) {
  if (!isExtendedScanHall(hall)) return false;
  if (hall === "stuce" && UNSCANNED_STUCE_TABS.has(tab)) return false;
  if (hall === "blc" && tab === "blc-drinks" && process.env.PLATE_SCAN_BLC_DRINKS !== "1") return false;
  return (process.env.PLATE_SCAN_TABS ?? "").split(",").some((scope) => scope.trim() === `${hall}/${tab}`);
}

// Off switch for the plate scanner. Set NEXT_PUBLIC_PLATE_SCAN=1 in Vercel to
// show Scan plate; it's read at build time, so changing it needs a redeploy.
export const plateScanEnabled = process.env.NEXT_PUBLIC_PLATE_SCAN === "1";

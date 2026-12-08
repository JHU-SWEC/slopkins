// Off switch for "Build me a plate". Set NEXT_PUBLIC_PLATE_BUILDER=1 in Vercel to
// show it; it's read at build time, so changing it needs a redeploy.
export const plateBuilderEnabled = process.env.NEXT_PUBLIC_PLATE_BUILDER === "1";

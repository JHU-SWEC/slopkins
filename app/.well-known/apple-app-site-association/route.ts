import { connection } from "next/server";

// Tells iPhones which of this site's links open in the app when it's
// installed. Only these: signing in to the website goes through /login and
// /auth/callback, which must stay in the browser. The app checks each link
// again (packages/core/src/links.ts) and sends back what it can't open.
const PATHS = ["/u/*", "/post/*", "/dining/*", "/auth/invite/*"];

export async function GET() {
  await connection(); // or the build would keep whatever the settings were then
  const { APPLE_TEAM_ID: team, APPLE_BUNDLE_ID: bundle } = process.env;
  if (!team || !bundle) return new Response("Not set up", { status: 404 });
  return Response.json(
    { applinks: { details: [{ appIDs: [`${team}.${bundle}`], components: PATHS.map((path) => ({ "/": path })) }] } },
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
}

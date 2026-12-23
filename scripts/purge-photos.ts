// Deletes the photos of posts deleted over 30 days ago, and any left by
// deleted accounts. Which files those are is decided by photos_to_purge in the
// migrations. Runs weekly from .github/workflows/purge-photos.yml.
//
//   npx tsx --env-file=.env.local scripts/purge-photos.ts --dry-run
import { snapshotClient } from "./plate-scan/snapshot-client";

const BATCH = 500;

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const supabase = snapshotClient();
  let removed = 0;
  for (;;) {
    const { data, error } = await supabase.rpc("photos_to_purge", { p_limit: BATCH });
    if (error) throw error;
    if (dryRun) {
      console.log(`Would delete ${data.length}${data.length === BATCH ? " or more" : ""} photos.`);
      return;
    }
    if (data.length === 0) break;
    // Through the Storage API: deleting the rows with SQL would leave the files.
    for (const bucket of new Set(data.map((file) => file.bucket_id))) {
      const names = data.filter((file) => file.bucket_id === bucket).map((file) => file.name);
      const result = await supabase.storage.from(bucket).remove(names);
      if (result.error) throw result.error;
      // Nothing removed means the next round would ask for the same files forever.
      if (result.data.length === 0) throw new Error(`Storage deleted none of ${names.length} files in ${bucket}`);
      removed += result.data.length;
    }
  }
  console.log(`Deleted ${removed} photos.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

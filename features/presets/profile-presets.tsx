import { ChevronDownIcon } from "@/lib/icons";
import { createClient } from "@/lib/supabase/server";
import { getMyPresets } from "@slopkins/core/presets/presets";
import { PresetList } from "./preset-list";

/**
 * Your plate presets, on your own profile only (they're private): a closed
 * dropdown, to rename or delete them. Nothing shows until you've saved one;
 * they're saved from the plate bar while logging.
 */
export async function ProfilePresets({ userId }: { userId: string }) {
  const presets = await getMyPresets(await createClient(), userId);
  if (presets.length === 0) return null;
  return (
    <details id="presets" className="group mt-5 scroll-mt-20 border-y border-gray-200">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2.5 text-[15px] focus-visible:outline-2 focus-visible:outline-slopkins-blue [&::-webkit-details-marker]:hidden">
        <span>
          Your presets <span className="text-gray-500">· {presets.length}</span>
          <span className="block text-[13px] text-gray-500">Only you can see these</span>
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-gray-500 group-open:rotate-180 motion-safe:transition-transform" strokeWidth={1.75} />
      </summary>
      <PresetList presets={presets} />
    </details>
  );
}

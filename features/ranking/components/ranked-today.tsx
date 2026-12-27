import Link from "next/link";
import { PlateThumb } from "./list-row";
import { SerifScore } from "./serif-score";
import { listBox } from "./styles";
import type { TodayPlate } from "@slopkins/core/ranking/queries";

/**
 * Plates ranked today, newest first, in the same rows as the rest of
 * Explore: the plate's photo, its name in the serif, who and where under it,
 * and its score. A row opens the post.
 */
export function RankedTodayList({ plates }: { plates: TodayPlate[] }) {
  return (
    <ul className={`overflow-hidden ${listBox}`}>
      {plates.map((plate) => (
        <li key={plate.meal_id}>
          <Link href={`/post/${plate.meal_id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-gray-50">
            <PlateThumb photoPath={plate.photo_path} />
            <div className="min-w-0 flex-1">
              <p className="font-serif text-[1.09rem] leading-tight text-pretty break-words">{plate.title}</p>
              <p className="mt-0.5 text-[13px] text-gray-500">{plate.detail}</p>
            </div>
            <SerifScore score={plate.score} sentiment={plate.sentiment} className="text-[1.06rem]" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

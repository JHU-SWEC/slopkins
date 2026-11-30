import { ImageResponse } from "next/og";
import { getBasicProfile } from "@/features/auth-social/profile/queries";
import { avatarSrc, shownName } from "@/features/auth-social/profile/shared";
import { monthBlocks, platesByDay } from "@/features/ranking/eatmap-data";
import { getRankedPlates } from "@/features/ranking/queries";
import { todayISO } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

// The picture that shows when someone pastes a profile link into Messages,
// Instagram, Discord, etc.: who it is, how many plates they've ranked, and
// their eatmap. Drawn with ImageResponse (flexbox only, inline styles).

export const alt = "A Slopkins profile";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NAVY = "#002d72";
const GRAY = "#6b7280";
// Same steps as the profile's eatmap: 0, 1, 2, 3+ plates.
const LEVELS = ["#eef0f3", "rgba(104, 172, 229, 0.4)", "#68ace5", NAVY];
const PADDING_X = 64;
const GAP = 6;
const MONTH_GAP = 18;

export default async function Image({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = await createClient();
  const profile = await getBasicProfile(supabase, {
    username: decodeURIComponent(username),
  });

  // Unknown username: just the app name.
  if (!profile) {
    return new ImageResponse(
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          alignItems: "center",
          justifyContent: "center",
          background: "white",
          color: NAVY,
          fontSize: 96,
          fontWeight: 700,
        }}
      >
        Slopkins
      </div>,
      size,
    );
  }

  const plates = await getRankedPlates(supabase, profile.id);
  const today = todayISO();
  const months = monthBlocks(today);
  const byDay = platesByDay(plates, months, today);
  // Six months span 26 to 31 weeks, so size the squares to fill the width.
  const weeks = months.reduce((n, block) => n + block.weeks, 0);
  const width = size.width - 2 * PADDING_X - (months.length - 1) * MONTH_GAP;
  const cell = Math.floor((width + GAP) / weeks) - GAP;
  // Nothing to show (e.g. a new account inviting friends): skip the gray grid
  // and center the name instead.
  const showMap = byDay.size > 0;
  const name = shownName(profile);
  const photo = avatarSrc(profile.avatar_url);

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        background: "white",
        padding: `56px ${PADDING_X}px`,
        color: NAVY,
        justifyContent: showMap ? "flex-start" : "center",
      }}
    >
      {/* Who: photo, name, @username, plate count. */}
      <div style={{ display: "flex", alignItems: "center" }}>
        {photo ? (
          <img
            src={photo}
            width={112}
            height={112}
            style={{ borderRadius: 56, objectFit: "cover" }}
            alt=""
          />
        ) : (
          <div
            style={{
              display: "flex",
              width: 112,
              height: 112,
              borderRadius: 56,
              background: NAVY,
              color: "white",
              fontSize: 52,
              fontWeight: 700,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {(profile.display_name?.trim() || profile.username)
              .charAt(0)
              .toUpperCase()}
          </div>
        )}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginLeft: 28,
            flex: 1,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 54,
              fontWeight: 700,
              lineHeight: 1.1,
            }}
          >
            {name}
          </div>
          <div
            style={{ display: "flex", fontSize: 28, color: GRAY, marginTop: 6 }}
          >
            {[
              profile.display_name ? `@${profile.username}` : null,
              plates.length === 0
                ? null
                : plates.length === 1
                  ? "1 plate ranked"
                  : `${plates.length} plates ranked`,
            ]
              .filter(Boolean)
              .join(" · ") || "on Slopkins"}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 34, fontWeight: 700 }}>
          Slopkins
        </div>
      </div>

      {/* The eatmap: one block per month, Sunday-first columns. */}
      {showMap && (
        <div
          style={{
            display: "flex",
            marginTop: "auto",
            marginBottom: "auto",
            alignItems: "flex-start",
          }}
        >
          {months.map((block, m) => (
            <div
              key={block.label}
              style={{
                display: "flex",
                flexDirection: "column",
                marginLeft: m === 0 ? 0 : MONTH_GAP,
              }}
            >
              <div style={{ display: "flex" }}>
                {Array.from({ length: block.weeks }, (_, week) => (
                  <div
                    key={week}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      marginLeft: week === 0 ? 0 : GAP,
                    }}
                  >
                    {Array.from({ length: 7 }, (_, row) => {
                      const i = week * 7 + row - block.offset;
                      const day = block.days[i];
                      const count = day ? (byDay.get(day)?.length ?? 0) : 0;
                      return (
                        <div
                          key={row}
                          style={{
                            width: cell,
                            height: cell,
                            marginTop: row === 0 ? 0 : GAP,
                            borderRadius: 6,
                            // Days outside the month (or after today) leave a gap.
                            background: day
                              ? LEVELS[Math.min(count, 3)]
                              : "transparent",
                          }}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  marginTop: 12,
                  fontSize: 22,
                  color: GRAY,
                }}
              >
                {block.label}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>,
    size,
  );
}

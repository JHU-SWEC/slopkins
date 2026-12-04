export type ActivityWatermarks = { viewer: string; social: string | null; favorites: string | null };
export type ActivityCountSource = { asOf: string; seen: string | null } & (
  { status: "ok"; count: number } | { status: "unavailable"; count: null }
);
export type ActivityBadgeData = {
  viewer: string;
  serviceDate: string;
  social: ActivityCountSource;
  favorites: ActivityCountSource;
};

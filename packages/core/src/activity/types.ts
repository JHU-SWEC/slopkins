import type { Profile } from "../profile/shared";

type PersonBasics = Pick<Profile, "id" | "username" | "display_name" | "avatar_url">;

/** One line on the Activity page. `at` is an ISO timestamp. */
export type ActivityItem =
  | {
      kind: "follow";
      key: string;
      at: string;
      person: PersonBasics;
      /** For the Follow back button. */
      iFollow: boolean;
    }
  | {
      /** They tagged you as eating with them, on their post. */
      kind: "tag";
      key: string;
      at: string;
      person: PersonBasics;
      /** Their post you're tagged in. */
      post: PostRef;
    }
  | {
      kind: "save";
      key: string;
      at: string;
      person: PersonBasics;
      /** Which of your meals they saved to Want to Try. */
      post: PostRef;
    }
  | {
      /**
       * comment: on your meal. reply: to your comment. mention: @you in a
       * comment. One line per comment: a reply that also @mentions you, on
       * your own meal, is just a reply.
       */
      kind: "comment" | "reply" | "mention";
      key: string;
      at: string;
      person: PersonBasics;
      /** The meal the comment is on: yours for "comment", anyone's otherwise. */
      post: PostRef;
      /** meal_comments.id: the row links to /post/<post.id>?comment=<commentId>. */
      commentId: number;
      body: string;
    }
  | {
      /** Everyone who liked one of your meals, in one line. */
      kind: "like";
      key: string;
      /** The newest like. */
      at: string;
      /** Who liked it most recently. */
      person: PersonBasics;
      /** Everyone else who liked it, newest first. */
      others: PersonBasics[];
      remaining?: number;
      post: PostRef;
    }
  | FavoriteOnMenuItem;

/** Which of your meals a notification is about, for its link and thumbnail. */
export type PostRef = {
  /** meals.id: the post lives at /post/<id>. */
  id: number;
  hall: { slug: string; name: string } | null;
  meal: string | null;
  /** Path in the meal-photos bucket, or null if it has no photo (or it was removed). */
  photoPath: string | null;
};

/** One of your favorite dishes is on today's menu. Not from a person. */
export type FavoriteOnMenuItem = {
  kind: "favorite";
  key: string;
  at: string;
  dishName: string;
  /** Where it's served today: each hall, with its meals or kitchens. */
  places: MenuPlace[];
};

/** Where a dish is served today: a hall, with its meals or kitchens. */
export type MenuPlace = { hall: { slug: string; name: string }; labels: string[] };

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

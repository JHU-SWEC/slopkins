import { cookies } from "next/headers";
import { Suspense } from "react";
import { INVITE_PROMPT_COOKIE } from "@/features/auth-social/invites/shared";
import { USERNAME_CHOSEN_COOKIE } from "@/features/auth-social/profile/shared";
import { TodaysMenu } from "@/features/dining/todays-menu";
import { Tour } from "@/features/tour/Tour";
import { BottomNav, NavLinks } from "./bottom-nav";
import { MealLogEntry, MealLogGuideProvider } from "./meal-log-guide";
import { NotificationsButton, NotificationsLink } from "./notifications-button";
import { PageRail } from "./page-rail";
import { MenuIcon, SettingsMenu } from "./settings-menu";
import { TopScrim } from "./top-scrim";
import { WinterFrame } from "@/features/winter/winter-frame";

// Shared shell for the app screens (tabs, bell, settings). There's no auth
// check here: each page decides what signed-out visitors see.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <MealLogGuideProvider>
      <div data-app className="@container min-h-screen bg-white pb-16 text-gray-900 md:pb-0 md:pl-[72px] lg:pl-52">
        <Suspense>
          <WinterFrame />
        </Suspense>
        {/* The main column is 37.5rem (600px, like X and Threads). Wide screens
            (xl): every page also gets a 17rem right-hand column, like X, so the
            two sit in the same centered spot everywhere and nothing moves as you
            switch tabs. It shows the best at each hall right now; Menus puts your plate there
            instead (see SideColumn), and the rank flow leaves it empty. */}
        <main className="mx-auto max-w-[39.5rem] px-4 py-8 xl:grid xl:max-w-[59.5rem] xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-12">
          <div className="min-w-0">{children}</div>
          <div className="hidden xl:block">
            {/* usePathname suspends on routes with unknown params. */}
            <Suspense>
              <PageRail>
                <TodaysMenu />
              </PageRail>
            </Suspense>
          </div>
        </main>
        {/* usePathname suspends on routes with unknown params. */}
        <Suspense fallback={<NavLinks />}>
          <BottomNav />
        </Suspense>
        <Suspense>
          <MealLogEntry />
        </Suspense>
        <TopScrim />
        {/* Phones: the bell sits in the top right, left of the settings menu. */}
        <Suspense fallback={<NotificationsLink />}>
          <NotificationsButton />
        </Suspense>
        {/* Phones: settings (and the tutorial) in the top-right corner. Laptops: in the sidebar. */}
        <SettingsMenu
          className="fixed right-3 top-3 z-50 md:hidden"
          buttonClassName="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-background text-gray-700 transition hover:bg-gray-100"
          menuClassName="absolute right-0 top-full mt-2"
        >
          <MenuIcon />
        </SettingsMenu>
        {/* First-visit guided tour; reads the pathname, so it suspends on its own. */}
        <Suspense>
          <AppTour />
        </Suspense>
      </div>
    </MealLogGuideProvider>
  );
}

async function AppTour() {
  const cookieStore = await cookies();
  const pendingInvite = cookieStore.get(INVITE_PROMPT_COOKIE)?.value;
  return <Tour waitForFeedInvite={Boolean(pendingInvite && pendingInvite === cookieStore.get(USERNAME_CHOSEN_COOKIE)?.value)} />;
}

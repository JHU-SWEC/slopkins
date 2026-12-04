import { BackToMenuTop } from "@/features/dining/back-to-menu-top";

// Every dining page: the overview (/dining) and each hall's menu (/dining/[slug]).
export default function DiningLayout({ children }: { children: React.ReactNode }) {
  return (
    // relative: wide screens' plate column (SideColumn, in the pages) lines up with the page's top.
    <div className="relative">
      <BackToMenuTop />
      {children}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { scrollBehavior } from "@/lib/scroll";
import { TopPill } from "@/lib/top-pill";

/** Where the pill goes: the hall tabs at the top of the page (HallHeading). */
const TARGET = "menu-top";

/**
 * A pill at the top of the menu column, there only once you're partway down a
 * menu: back up to the hall's name, meal tabs and search.
 */
export function BackToMenuTop() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const update = () => {
      const target = document.getElementById(TARGET);
      // Shown once the hall's name and meal tabs are well out of sight (half a
      // screen above you), so it works on short menus like the BLC's too.
      setShown(target ? target.getBoundingClientRect().top < -window.innerHeight * 0.5 : false);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <TopPill
      shown={shown}
      onClick={() => document.getElementById(TARGET)?.scrollIntoView({ block: "start", behavior: scrollBehavior() })}
    >
      Top of menu
    </TopPill>
  );
}

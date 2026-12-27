"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Page } from "@slopkins/core/pagination";
import type { EmptyAction } from "@/lib/ui";
import { PageControls, usePagedList } from "@/lib/use-paged-list";
import { PeopleList } from "./people-list";
import type { Person } from "@slopkins/core/social/queries";

const personKey = (person: Person) => person.id;

export function PagedPeople({ initial, endpoint, viewerId, ownFollowing, empty, emptyAction }: {
  initial: Page<Person>; endpoint: string; viewerId: string | null; ownFollowing: boolean;
  empty: string; emptyAction?: EmptyAction;
}) {
  const router = useRouter();
  const [start, setStart] = useState(initial);
  const [generation, setGeneration] = useState(0);
  const [reloadFrom, setReloadFrom] = useState<Page<Person> | null>(null);
  if (reloadFrom && initial !== reloadFrom) {
    setStart(initial);
    setGeneration(generation + 1);
    setReloadFrom(null);
  }
  return <PeopleTraversal key={generation} initial={start} endpoint={endpoint} viewerId={viewerId}
    ownFollowing={ownFollowing} empty={empty} emptyAction={emptyAction}
    reload={() => { setReloadFrom(initial); router.refresh(); }} />;
}

function PeopleTraversal({ initial, endpoint, viewerId, ownFollowing, empty, emptyAction, reload }: {
  initial: Page<Person>; endpoint: string; viewerId: string | null; ownFollowing: boolean;
  empty: string; emptyAction?: EmptyAction; reload: () => void;
}) {
  const list = usePagedList({ initial, url: endpoint, itemKey: personKey });
  const [following, setFollowing] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const onChange = (event: Event) => {
      const { id, following: value } = (event as CustomEvent<{ id: string; following: boolean }>).detail;
      if (ownFollowing && value) reload();
      else setFollowing((current) => ({ ...current, [id]: value }));
    };
    window.addEventListener("slopkins:following", onChange);
    return () => window.removeEventListener("slopkins:following", onChange);
  }, [ownFollowing, reload]);
  const people = list.items.flatMap((person) => {
    const value = following[person.id];
    if (value === false && ownFollowing) return [];
    return [{ ...person, iFollow: value ?? person.iFollow }];
  });
  return <>
    <PeopleList people={people} viewerId={viewerId} empty={empty} emptyAction={emptyAction} />
    <PageControls list={list} reload={reload} />
  </>;
}

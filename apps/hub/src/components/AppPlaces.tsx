"use client";

import { useSay } from "language/react";
import { useEffect, useRef } from "react";
import { Icon } from "ui/react";
import { type AppAddress, type AppPlace, APPS, atPlace } from "@/lib/apps";
import { TalkLink } from "./TalkLink";
import { useThings } from "./Things";

export function Count({ of }: { of: number | null }) {
  const say = useSay();
  return of ? <b className="count"><span aria-hidden="true">{of}</span><span className="vh">{say(`, czeka: ${of}`, `, waiting: ${of}`)}</span></b> : null;
}

/** What its agent says that there is to go through one by one, or the things of one kind. Null when the agent is silent, because the number would not be true. */
export function useAppCount() {
  const { partOf } = useThings().waiting;
  return (app: AppAddress["app"], counts: NonNullable<AppPlace["counts"]> = "matters") => {
    const { things, matters, silent } = partOf(APPS[app].agent);
    return silent ? null : counts === "matters" ? matters ?? null : things?.filter(({ kind }) => kind === counts).length ?? null;
  };
}

/** In the column, and on a phone in a `row` at the top, which has the place for adding too. */
export function AppPlaces({ at, row }: { at: AppAddress; row?: boolean }) {
  const say = useSay();
  const count = useAppCount();
  const { name, places, add } = APPS[at.app];
  const all: readonly AppPlace[] = row ? [...places, { ...add, icon: "plus" }] : places;
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { if (row) nav.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [row, at.place]);
  return (
    <nav ref={nav} className={row ? "places" : undefined} aria-label={say(name.pl, name.en)}>
      {all.map(({ id, name, icon, counts }) => (
        <TalkLink key={id} href={atPlace(at, id)} title={say(name.pl, name.en)} aria-current={at.place === id ? "page" : undefined}><Icon name={icon} /><span>{say(name.pl, name.en)}</span>{counts && <Count of={count(at.app, counts)} />}</TalkLink>
      ))}
    </nav>
  );
}

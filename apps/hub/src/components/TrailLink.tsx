import { say } from "language";
import Link from "next/link";
import { canStart, trailAddress, type TrailStart } from "@/lib/trail/address";

/** Nothing when a trail cannot begin there. `of` says whose it is where many links stand together. */
export function TrailLink({ of, className, ...start }: TrailStart & { of?: string; className?: string }) {
  if (!canStart(start)) return null;
  return <Link className={className} href={trailAddress(start)} aria-label={of && say(`Nić faktury ${of}`, `Trail of the invoice ${of}`)}>{of ? say("Nić", "Trail") : say("Pokaż nić", "Show the trail")}</Link>;
}

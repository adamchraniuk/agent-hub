import { expect, test } from "bun:test";
import { addressIn, appAt, atPlace, mayUseApp, placeFor, plotsPlaceFor } from "./apps";

const at = (address: string) => { const { pathname, searchParams } = new URL(address, "http://hub"); return appAt(pathname, searchParams); };

test("an address of an app is read and written back, and one with something unknown leads to the first place without it", () => {
  const whole = "/apps/invoices/queue?company=k1&month=2026-12&finding=missing%3Ak1&c=talk";
  expect(addressIn(at(whole)!)).toBe(whole);
  expect(addressIn(at("/apps/invoices?company=k1&embed=1&to=https://x&tab=queue")!)).toBe("/apps/invoices/start?company=k1");
  expect(addressIn(at("/apps/invoices/nowhere")!)).toBe("/apps/invoices/start");
  expect(addressIn(at(`/apps/invoices/list?company=${"x".repeat(300)}`)!)).toBe("/apps/invoices/list");
  for (const outside of ["/", "/apps", "/apps/nowhere/list", "/apps/invoices/list/more", "/artifacts/apps"]) expect(at(outside)).toBeNull();
});

test("another place keeps the company, the month, the filters and the conversation, but not the thing that was open", () => {
  expect(atPlace(at("/apps/invoices/list?company=k1&month=2026-12&state=new&invoice=i1&c=t")!, "report")).toBe("/apps/invoices/report?company=k1&month=2026-12&state=new&c=t");
});

test("an address of the plots holds only the number of a plot, and another place closes the project", () => {
  const whole = "/apps/plots/projects?parcel=326201_1.4119.16%2F9&variant=1&step=design&c=talk";
  expect(addressIn(at(whole)!)).toBe(whole);
  for (const wrong of ["https://x", "326201_1", "326201_1.4119.16/9 more", "../settings"]) expect(addressIn(at(`/apps/plots/projects?parcel=${encodeURIComponent(wrong)}&variant=-1&company=k1`)!)).toBe("/apps/plots/projects");
  expect(atPlace(at(whole)!, "tasks")).toBe("/apps/plots/tasks?c=talk");
  expect(at("/apps/plots/list")!.place).toBe("projects");
  expect([plotsPlaceFor({ parcel: "326201_1.4119.16/9" }).place, plotsPlaceFor({ at: "14.5,53.4,17" }).place]).toEqual(["projects", "new"]);
});

test("an answer leads to the place that shows what it is about", () => {
  const place = (view: Parameters<typeof placeFor>[0]) => placeFor(view).place;
  expect([place({ company: "k1" }), place({ invoice: "i" }), place({ message: "m" }), place({ import: "x" }), place({ tab: "queue", finding: "f" })]).toEqual(["list", "list", "messages", "add", "queue"]);
});

test("an app is only for the role that may use it", () => {
  expect([mayUseApp(null, { role: "guest" }), mayUseApp({ role: "guest" }, { role: "guest" }), mayUseApp({ role: "guest" }, { role: "user" }), mayUseApp({ role: "admin" }, { role: "user" })]).toEqual([false, true, false, true]);
});

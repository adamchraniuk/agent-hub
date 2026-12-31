import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PlotLine } from "./PlotLine";

const card = { parcelId: "326201_1.4119.16/9", area: 2077, zone: "3MNW", variants: 0, zoningRead: false, zoningConfirmed: false };

test("a site is named by all its plots, and a card without them by its one plot", () => {
  expect(renderToStaticMarkup(<PlotLine data={{ ...card, plots: [card.parcelId, "326201_1.4119.16/10"] }} />)).toMatch(/<strong>\S+ 16\/9 \+ 16\/10<\/strong>/);
  expect(renderToStaticMarkup(<PlotLine data={card} />)).toContain(card.parcelId);
});

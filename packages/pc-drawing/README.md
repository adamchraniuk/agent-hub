# pc-drawing

A computer as an assembly drawing with numbered parts, and a slider that tries another budget. The hub and pc-builder show the same one. Texts on the screen are in Polish and English through [language](../language), and the look needs [ui](../ui).

```tsx
import { PcSheet } from "pc-drawing/react";
import "pc-drawing/style.css";   // after ui/style.css

<PcSheet id={key} card={{ name, total, lines }} load={() => askTheAgent()} onTake={(taken) => send(taken)}>{aboutThisBuild}</PcSheet>
```

`load` is called once for a build and gives a `Trial`: a build for every step of the slider, with gains, losses and sentences made by the agent, and `better`, a build that uses money left in the budget of now. So moving the slider asks nothing. Without `load` there is only the drawing with the list. Without `onTake` a build can be tried and not taken; `instead` then says what to do. `own` stands in place of the list of the person's own build.

| File | What it does |
|---|---|
| `index.ts` | The data: lines of a build with facts for the drawing, and a trial. The PC builder makes them, and the fixed numbers of the parts are here |
| `PcDrawing.tsx` | The drawing. Lengths and kinds of parts come from the facts, an unknown size is drawn as a typical one, and there is no scale |
| `PcSheet.tsx` | The drawing, the slider, the note and the list of parts |
| `style.css` | The look, on the ground `--desk`. `--pc-stick` is where the slider stops on a phone, `--pc-bleed` how far it goes past its column |

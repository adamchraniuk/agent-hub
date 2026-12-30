import type { Build } from "../define";
import type { PieceSet } from "../piece";
import { BUILDS as swing } from "./swing/builds";
import { BUILDS as compost } from "./compost/builds";
import { BUILDS as shed } from "./shed/builds";
import { BUILDS as gazebo } from "./gazebo/builds";
import { BUILDS as carport } from "./carport/builds";
import { BUILDS as dining } from "./dining/builds";
import { BUILDS as lounge } from "./lounge/builds";
import { BUILDS as lounger } from "./lounger/builds";
import { BUILDS as bench } from "./bench/builds";
import { BUILDS as hammock } from "./hammock/builds";
import { BUILDS as grill } from "./grill/builds";
import { BUILDS as firepit } from "./firepit/builds";
import { BUILDS as trampoline } from "./trampoline/builds";
import { BUILDS as sandbox } from "./sandbox/builds";
import { BUILDS as planter } from "./planter/builds";
import { BUILDS as rainBarrel } from "./rain-barrel/builds";

const ALL = {
  swing, compost, shed, gazebo, carport, dining, lounge, lounger, bench, hammock, grill, firepit, trampoline, sandbox, planter, "rain-barrel": rainBarrel,
};
export const BUILDS = ALL as unknown as Record<PieceSet, Record<string, Build>>;

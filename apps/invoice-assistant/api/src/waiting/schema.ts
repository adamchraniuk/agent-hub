import { z } from "zod";
import { closing } from "../findings/schema.ts";

/** A reason closes the thing as fine, and null opens it again. */
export const settling = z.strictObject({ fine: closing.shape.reason.nullable() });
export type Settling = z.infer<typeof settling>;

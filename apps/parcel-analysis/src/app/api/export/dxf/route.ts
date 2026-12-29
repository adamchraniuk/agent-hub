import { toDxf } from "@/lib/export/dxf";
import { fixtureName } from "@/lib/demo";
import { asTask } from "@/lib/server/gate";
import { parcelParam, respond, variantParam } from "@/lib/server/respond";
import { exportInput } from "@/lib/server/service";

export const GET = (request: Request) =>
  respond(request, "guest", () => asTask(async () => {
    const input = await exportInput(parcelParam(request), variantParam(request));
    return new Response(toDxf(input), {
      headers: { "Content-Type": "application/dxf", "Content-Disposition": `attachment; filename="${fixtureName(input.card.id)}-${variantParam(request) + 1}.dxf"` },
    });
  }));

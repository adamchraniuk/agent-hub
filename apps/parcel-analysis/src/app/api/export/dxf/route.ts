import { toDxf } from "@/lib/export/dxf";
import { fixtureName } from "@/lib/demo";
import { asExport } from "@/lib/server/gate";
import { parcelParam, respond, variantParam } from "@/lib/server/respond";
import { exportInput } from "@/lib/server/service";
import { morePlots } from "@/lib/site";
import { withCatalogue } from "@/lib/server/store";

export const GET = (request: Request) =>
  respond(request, "guest", () => asExport(() => withCatalogue(async () => {
    const input = await exportInput(parcelParam(request), variantParam(request));
    return new Response(toDxf(input), {
      headers: { "Content-Type": "application/dxf", "Content-Disposition": `attachment; filename="${fixtureName(input.card.id)}${morePlots(input.card)}-${variantParam(request) + 1}.dxf"` },
    });
  })));

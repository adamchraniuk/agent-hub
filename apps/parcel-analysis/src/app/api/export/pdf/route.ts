import { toPdf } from "@/lib/export/pdf";
import { fixtureName } from "@/lib/demo";
import { asExport } from "@/lib/server/gate";
import { parcelParam, respond, variantParam } from "@/lib/server/respond";
import { exportInput } from "@/lib/server/service";
import { morePlots } from "@/lib/site";
import { withCatalogue } from "@/lib/server/store";

export const GET = (request: Request) =>
  respond(request, "guest", () => asExport(() => withCatalogue(async () => {
    const input = await exportInput(parcelParam(request), variantParam(request));
    return new Response((await toPdf(input)) as BodyInit, {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${fixtureName(input.card.id)}${morePlots(input.card)}-${variantParam(request) + 1}.pdf"` },
    });
  })));

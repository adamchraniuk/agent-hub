import { toPdf } from "@/lib/export/pdf";
import { fixtureName } from "@/lib/demo";
import { parcelParam, respond, variantParam } from "@/lib/server/respond";
import { exportInput } from "@/lib/server/service";

export const GET = (request: Request) =>
  respond(request, "guest", async () => {
    const input = await exportInput(parcelParam(request), variantParam(request));
    return new Response((await toPdf(input)) as BodyInit, {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${fixtureName(input.card.id)}-${variantParam(request) + 1}.pdf"` },
    });
  });

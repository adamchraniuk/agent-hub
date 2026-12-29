import { BadRequestException, StandardSchemaValidationPipe } from "@nestjs/common";

const key = (segment: PropertyKey | { key: PropertyKey }) => String(typeof segment === "object" ? segment.key : segment);

/** Checks every `@Body({ schema })` against its zod schema and reports the first problem. */
export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: ([issue]) => {
    const where = issue?.path?.length ? `${issue.path.map(key).join(".")}: ` : "";
    return new BadRequestException(`Invalid request: ${where}${issue?.message ?? "bad body"}`);
  },
});

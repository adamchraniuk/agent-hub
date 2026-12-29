import { BadRequestException, StandardSchemaValidationPipe } from "@nestjs/common";

export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: ([issue]) => new BadRequestException(issue?.message ?? "Nieprawidłowe dane."),
});

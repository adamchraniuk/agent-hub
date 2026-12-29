import { BadRequestException, StandardSchemaValidationPipe } from "@nestjs/common";
import { say } from "language";

export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: ([issue]) => new BadRequestException(issue?.message ?? say("Nieprawidłowe dane.", "Invalid data.")),
});

import { BadRequestException, StandardSchemaValidationPipe } from "@nestjs/common";
import { say } from "language";

export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: () => new BadRequestException(say("Nieprawidłowe dane.", "Invalid data.")),
});

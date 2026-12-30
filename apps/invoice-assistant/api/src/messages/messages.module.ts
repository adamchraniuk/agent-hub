import { Module } from "@nestjs/common";
import { OfficeModule } from "../office/office.module.ts";
import { MessagesController } from "./messages.controller.ts";
import { MessagesService } from "./messages.service.ts";

@Module({ imports: [OfficeModule], controllers: [MessagesController], providers: [MessagesService], exports: [MessagesService] })
export class MessagesModule {}

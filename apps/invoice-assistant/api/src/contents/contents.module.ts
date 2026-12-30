import { Module } from "@nestjs/common";
import { ContentsService } from "./contents.service.ts";

@Module({ providers: [ContentsService], exports: [ContentsService] })
export class ContentsModule {}

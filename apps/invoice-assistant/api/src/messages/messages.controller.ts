import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import type { Identity } from "auth-client";
import { Access, Who } from "auth-client/nest";
import { MessagesService } from "./messages.service.ts";
import { type Editing, editing, type MessagesQuery, messagesQuery, type Sending, sending } from "./schema.ts";

@Access("guest")
@Controller("messages")
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  list(@Who() { id }: Identity, @Query({ schema: messagesQuery }) query: MessagesQuery) {
    return this.messages.list(id, query);
  }

  @Get(":id")
  one(@Who() { id: owner }: Identity, @Param("id") id: string) {
    return this.messages.one(owner, id);
  }

  @Post(":id/edit")
  edit(@Who() { id: owner }: Identity, @Param("id") id: string, @Body({ schema: editing }) letter: Editing) {
    return this.messages.edit(owner, id, letter);
  }

  @Post(":id/send")
  send(@Who() { id: owner }: Identity, @Param("id") id: string, @Body({ schema: sending }) seen: Sending) {
    return this.messages.send(owner, id, seen);
  }
}

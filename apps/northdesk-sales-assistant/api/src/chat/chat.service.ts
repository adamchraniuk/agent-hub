import { BadRequestException, Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { convertToModelMessages, toUIMessageStream } from "ai";
import { say } from "language";
import { acceptsSkills, MAX_MESSAGES, MAX_TEXT_PART_CHARS, runAgent } from "../agent/agent.ts";
import { createProofAttempts } from "../agent/proofAttempts.ts";
import { type AgentDeps, createTools } from "../agent/tools.ts";
import type { CartridgeHint } from "../backoffice/compatibility.ts";
import { BACKOFFICE } from "../backoffice/tokens.ts";
import { places } from "../core/places.ts";
import { CHAT_MODEL, CLOCK, type Clock, ENV, type Env } from "../core/tokens.ts";
import type { ResolvedModel } from "../llm.ts";
import { refuseUnsignedApprovals } from "./approvals.ts";
import type { ChatObserver, ChatOwner } from "./observer.ts";
import type { ChatBody } from "./schema.ts";
import { APPROVAL_SECRET, CARTRIDGE_HINT, CHAT_OBSERVER } from "./tokens.ts";

@Injectable()
export class ChatService {
  private readonly proofsOf: ReturnType<typeof createProofAttempts>;

  constructor(
    @Inject(BACKOFFICE) private readonly deps: AgentDeps,
    @Inject(CHAT_MODEL) private readonly chat: ResolvedModel,
    @Inject(CARTRIDGE_HINT) private readonly cartridgeHint: CartridgeHint | null,
    @Inject(CHAT_OBSERVER) private readonly observer: ChatObserver,
    @Inject(ENV) private readonly env: Env,
    @Inject(CLOCK) private readonly now: Clock,
    @Inject(APPROVAL_SECRET) private readonly approvalSecret: Uint8Array,
  ) {
    this.proofsOf = createProofAttempts(now);
  }

  async answer({ id, messages, skills }: ChatBody, who: ChatOwner, abortSignal: AbortSignal) {
    if (!this.chat.ok) throw new ServiceUnavailableException(this.chat.reason());
    refuseOversized(messages);
    await refuseUnsignedApprovals(messages, this.approvalSecret);
    // `useChat` sends its chat id; a hand-written client may not, and the first message id is as stable.
    const chatId = id ?? messages[0]?.id;
    const model = places.model(this.chat.model);
    const { deps, observer } = this;
    const today = this.now();
    const proofs = this.proofsOf(who.id);
    const tools = createTools(deps, observer.onToolCall, today, { cartridgeHint: this.cartridgeHint ?? undefined, sentBy: who.id, proofs });
    const unfinished = say("Asystent nie dokończył tej odpowiedzi. Spróbuj ponownie za chwilę.", "The assistant could not finish this answer. Try again in a moment.");
    // The SDK calls a response completed when only a later step of it failed.
    let failed = false;
    const result = runAgent(
      {
        deps,
        model,
        today,
        abortSignal,
        proofs,
        approvalSecret: this.approvalSecret,
        messages: await convertToModelMessages(messages, { tools }),
        skills: acceptsSkills(this.env) ? skills : [],
        onError: (error) => {
          failed = true;
          observer.onError(error);
        },
      },
      tools,
    );
    return toUIMessageStream({
      stream: result.stream,
      originalMessages: messages,
      onError: () => unfinished,
      // Tool errors (unknown SKU, an account that could not be confirmed) are written to be safe to show the customer.
      redactToolErrors: false,
      onEnd: async ({ messages: all, outcome }) => {
        if (chatId && outcome.status === "completed" && !failed) await observer.onConversation({ chatId, messages: all, who });
      },
    });
  }
}

function refuseOversized(messages: ChatBody["messages"]): void {
  if (messages.length > MAX_MESSAGES) {
    throw new BadRequestException(say(`Ta rozmowa ma ponad ${MAX_MESSAGES} wiadomości. Zacznij nową.`, `This chat has more than ${MAX_MESSAGES} messages. Start a new chat.`));
  }
  const tooLong = messages.some(
    ({ role, parts }) => role === "user" && parts.some((part) => part.type === "text" && String(part.text).length > MAX_TEXT_PART_CHARS),
  );
  if (tooLong) {
    throw new BadRequestException(
      say(
        `Wiadomość ma ponad ${MAX_TEXT_PART_CHARS} znaków. Skróć ją i wyślij ponownie.`,
        `A message is longer than ${MAX_TEXT_PART_CHARS} characters. Shorten it and send it again.`,
      ),
    );
  }
}

# Agent protocol

An agent that works in the hub gives two addresses. The stream is an AI SDK UI message stream.

Every request carries `Authorization: Bearer <token>` with the person for whom the hub works. The token comes from the login service and says `via: "hub"`. The agent checks it with [auth-client](../../../packages/auth-client) and keeps what it saves for that person.

## `GET /api/agent`

`{ protocol: 1, model: { ready, name, message }, skills, graph, example }`

- `skills: true` says that the agent accepts skills. Without it the hub does not send them.
- The hub sends `accept-language: pl` or `en` with each request. Statuses, steps, labels of cards and errors come back in this language. The answer itself is in the language of the message.
- The hub draws the graph, but the agent describes it, so a change in the agent needs no change in the hub. The format is `AgentGraph` from [agent-graph](../../../packages/agent-graph), and its texts are in English.

## `POST /api/agent/chat`

The body is `{ text, last, selected, skills }`, the response is one answer.

- `last`: the data of the agent's last card in this conversation. The agent itself remembers no conversation.
- `selected`: the build or layout chosen on the screen.
- `skills`: a list of `{ id, version, name, description, content }`. The field is missing when the agent has no skill.

Parts of the stream:

| Part | Meaning |
|---|---|
| `data-status` | what is going on now |
| `data-step` | a finished step and its way through the graph |
| `data-pcBuilds`, `data-parcel`, `data-text` | a card |
| `data-map` | asks the hub to show the map of plots |
| `data-choices` | buttons |
| text | the answer |

With each message the hub sends the header `x-hub-run`, the number of its task. An agent that asks a model saves each call with [model-usage](../../../packages/model-usage), together with that number. It believes the header only when the hub sends the request (`viaHub`), and `fromRequest` checks that. The part `data-usage`, which agents sent earlier, is accepted and left out.

The description of an agent for the router stays in the hub (`src/lib/agents/registry.ts`), because the router must also know an agent that is down.

## Decisions behind the hub

- Everything belongs to a person: a conversation, its tasks and its skills. Somebody else's looks like something that does not exist. An admin sees everything of the work: all runs with their requests and results, skills, and the replay of a run with its messages. The list of conversations shows only one's own.
- A skill works only in its writer's conversations. An admin can share it with everyone, and from then on only admins change it, because it speaks to everyone's agents.
- At most two tasks run at once, and never two for the same agent in one conversation. Choosing an agent and the hub's own answers have a queue of their own.
- A task is broken off after 20 minutes (`TASK_MINUTES`), so an agent that never ends does not hold a place in the queue. The time in the queue does not count.
- Tokens and costs are in the table `usage.calls`, one row for each model call, written by the program that asks the model. So they are there also after Stop, for work outside the chat, and after the conversation is deleted. The provider does not tell the tokens of a call that was cut off. The PC builder, the texts and Northdesk do not save theirs yet.
- Nothing repeats by itself, so an order cannot go out twice. After a crash a task is "interrupted", and after an error there is a button to try again.
- Agents decide on their own and say what they assumed. They ask only before sending an order, before deleting changes made by hand, and when they cannot start without an answer.
- Orders and plot projects stay with the agents, and their version is the true one.
- An agent gets the full text of all its skills (at most 10, 6000 characters each), after its own rules. Skills do not affect the reading of data, such as the requirements of a computer or the parameters of a plan.
- Northdesk accepts skills only with `ACCEPT_SKILLS=1`, which the hub sets when it starts the agent, and only from the hub: a person who opens its own panel cannot add instructions.
- Northdesk has a stream of its own from before this protocol, so its cards and types are copied in `src/lib/agents/vendor/northdesk`.

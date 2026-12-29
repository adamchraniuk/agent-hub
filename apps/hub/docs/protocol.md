# Agent protocol

An agent that works in the hub gives two addresses. The stream is an AI SDK UI message stream.

## `GET /api/agent`

`{ protocol: 1, model: { ready, name, message }, skills, graph, example }`

- `skills: true` says that the agent accepts skills. Without it the hub does not send them.
- The hub draws the graph, but the agent describes it, so a change in the agent needs no change in the hub.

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
| `data-choices` | buttons |
| text | the answer |

The description of an agent for the router stays in the hub (`src/lib/agents/registry.ts`), because the router must also know an agent that is down.

## Decisions behind the hub

- At most two tasks run at once, and never two for the same agent in one conversation. Choosing an agent and the hub's own answers have a queue of their own.
- Nothing repeats by itself, so an order cannot go out twice. After a crash a task is "interrupted", and after an error there is a button to try again.
- Agents decide on their own and say what they assumed. They ask only before sending an order, before deleting changes made by hand, and when they cannot start without an answer.
- Orders and plot projects stay with the agents, and their version is the true one.
- An agent gets the full text of all its skills (at most 10, 6000 characters each), after its own rules. Skills do not affect the reading of data, such as the requirements of a computer or the parameters of a plan.
- Northdesk accepts skills only with `ACCEPT_SKILLS=1`, which the hub sets when it starts the agent, because its API can be opened to other machines (`API_HOST`), where customers could reach it. By default it answers only this computer.
- Northdesk has a stream of its own from before this protocol, so its cards and types are copied in `src/lib/agents/vendor/northdesk`.

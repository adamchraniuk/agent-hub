# Security

This is a local demo. It listens on 127.0.0.1, so do not expose it to a network.

What protects it now:

- Every address needs an account of the [system's login](../auth), or a token from the hub.
- Requests from other websites or host names are refused.
- The page has a strict content policy: no code, images or connections from outside.
- Request bodies are small, JSON only, and checked against a schema.
- At most two model calls at a time. The others wait in a queue.
- One piece of work at a time for each person, and at most ten people served or waiting. Further requests are refused. Whoever leaves gives the place back.
- The model gets no tools. Through Claude Code it runs with tools, settings and saved sessions switched off, and with only the few environment variables it needs.
- Logs and error messages do not contain what the user wrote or what the provider answered.

Before you serve it to other people, add at least limits per user over time (nothing counts how much one person uses in a day), HTTPS and an API key instead of the subscription.

Found a problem? Use "Report a vulnerability" in the Security tab of the repository.

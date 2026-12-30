# The hub keeps artifacts apart from conversations

Results of agents used to live only inside messages, so they disappeared with the conversation. The hub now saves artifacts and their versions in tables of its own, and deleting a conversation leaves them. People come back to a result, not to the talk that made it.

## Consequences

- A deleted conversation may leave personal data in an artifact, so the dialog that deletes a conversation says so, and an artifact can be deleted on its own.
- A plot project stays with the plot agent, which has no versions. Its artifact only points to the current project.

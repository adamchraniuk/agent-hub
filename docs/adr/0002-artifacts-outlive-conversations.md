# The hub keeps artifacts apart from conversations

Results of agents used to live only inside messages, so they disappeared with the conversation. The hub now saves artifacts and their versions in tables of its own, and deleting a conversation leaves them. People come back to a result, not to the talk that made it.

## Consequences

- A deleted conversation may leave personal data in an artifact, so the dialog that deletes a conversation says so, and an artifact can be deleted on its own.
- The artifact of a corrected text also keeps the text from before the correction, so that the fixes can still be seen, taken and left. The dialog says this too.
- A plot project stays with the plot agent, which has no versions. Its artifact only points to the current project.

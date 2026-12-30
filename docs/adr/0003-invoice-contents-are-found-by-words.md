# The contents of invoices are found by words, without embeddings

The accounting agent answers questions about what stands in the documents. Usually such passages are found with embeddings. We search by words in the Postgres that is already there: Claude has no embeddings, so they would need a second provider with a key of its own, or a local model that every computer has to download. An Office is small, at most 200 imports, and its questions name goods and terms that stand in the documents.

The model that reads the question also gives its words in their Polish forms and with synonyms. Code finds and ranks the passages, the model answers only from the best of them, and code checks its numbers and quotes against them.

## Consequences

- Polish letters are folded and endings are cut in our code, not in the database. Postgres has no Polish dictionary, its lower case depends on the locale, which differs between the local server and Docker, and an extension would have to be there in both. We use only the built-in `tsvector` and `tsquery`.
- A question whose meaning has no word in common with the document, nor a synonym that the model thinks of, finds nothing. The answer then says so.
- We come back to embeddings when `bun run eval:search` or real questions show right invoices missing from the first five passages because of other words for the same thing, when documents other than invoices join, or when the project gets a provider with embeddings for another reason. The passages stay as they are, and only the search changes.

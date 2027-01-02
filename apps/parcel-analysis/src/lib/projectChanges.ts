const NAME = "agent-hub.plots";
const PAGE = Math.random();

/** Other tabs of the same browser show the change at once. */
export function tellOfChange(): void {
  const channel = new BroadcastChannel(NAME);
  channel.postMessage(PAGE);
  channel.close();
}

/** Returns the way to stop. */
export function hearOfChanges(heard: () => void): () => void {
  const channel = new BroadcastChannel(NAME);
  channel.onmessage = ({ data }) => { if (data !== PAGE) heard(); };
  return () => channel.close();
}

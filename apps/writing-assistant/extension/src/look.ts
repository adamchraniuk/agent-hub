import tokens from "ui/tokens.css" with { type: "text" };

/** On the box inside the shadow root and not on `:host`, because the page can style the host and would then change the colours. The system decides about the mode: the choice in the hub is in a cookie, and we agreed to ask for no new permission. */
export const lookOf = (box: string): string => tokens.replaceAll(":root", box);

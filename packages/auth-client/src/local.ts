const LOCAL = /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/;

/** The apps run only on their owner's computer. Other hosts and websites are turned away before anyone is asked who they are. */
export function fromThisApp(headers: Headers): boolean {
  const host = headers.get("host") ?? "";
  if (!LOCAL.test(host)) return false;
  const origin = headers.get("origin");
  if (origin && origin !== `http://${host}`) return false;
  const site = headers.get("sec-fetch-site");
  const navigation = headers.get("sec-fetch-mode") === "navigate";
  return !site || site === "same-origin" || site === "none" || navigation;
}

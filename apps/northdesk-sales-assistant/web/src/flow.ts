export function codeRef(path: string): string {
  return path.replace("#L", ":");
}

export function json(value: unknown, limit = 4000): string {
  const text = JSON.stringify(value, null, 2) ?? "";
  return text.length <= limit ? text : `${text.slice(0, limit)}\n…`;
}

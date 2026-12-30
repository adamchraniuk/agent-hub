import type { Request } from "express";

export const headersOf = ({ headers }: Request) => new Headers(Object.entries(headers).flatMap(([name, value]) => (value === undefined ? [] : [[name, String(value)] as [string, string]])));

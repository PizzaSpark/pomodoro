import { classic } from "./classic"
import { midnight } from "./midnight"
import type { Template } from "./types"

/** Every template users can pick. Add new ones here. */
export const TEMPLATES: Template[] = [classic, midnight]

export function getTemplate(id: string): Template {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0]
}

export function resolveColors(t: Template, overrides: Record<string, Record<string, string>>) {
  const mine = overrides[t.id] ?? {}
  return Object.fromEntries(t.colors.map((c) => [c.key, mine[c.key] ?? c.default]))
}

export type { Template } from "./types"

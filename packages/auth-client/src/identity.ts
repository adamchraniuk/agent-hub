export const ROLES = ["guest", "user", "admin"] as const;
export type Role = (typeof ROLES)[number];

export interface Identity {
  id: string;
  role: Role;
  name: string;
  /** Guests that this person was before signing in: what they made now belongs to this account. */
  guests: string[];
  /** Set when the hub does a task for this person, which may be long after they closed the page. */
  viaHub: boolean;
}

export const allows = (identity: Identity, needed: Role): boolean => ROLES.indexOf(identity.role) >= ROLES.indexOf(needed);
export const isRole = (value: unknown): value is Role => ROLES.includes(value as Role);

import { nanoid } from "nanoid";

/** Fixed ids from the practice company, unique per workspace: wid("ws_1", "per_maya") is "ws_1_per_maya". */
export const wid = (workspaceId: string, short: string) => `${workspaceId}_${short}`;
/** The short part again, for looking up fixtures and stripe accounts. */
export const shortId = (workspaceId: string, id: string) => (id.startsWith(`${workspaceId}_`) ? id.slice(workspaceId.length + 1) : id);
export const newId = (prefix: string) => `${prefix}_${nanoid(12)}`;

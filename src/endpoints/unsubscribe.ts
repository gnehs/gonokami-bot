import { EndpointError } from "sdk";
import { requireUser, type EndpointContext } from "../lib/guard.ts";
import { unsubscribe } from "../lib/number.ts";

export default async function (input: { chatId?: number }, ctx: EndpointContext): Promise<{ ok: true }> {
  const user = requireUser(ctx);
  if (!Number.isSafeInteger(input.chatId)) throw new EndpointError("找不到這筆訂閱", { code: "INVALID_CHAT" });
  await unsubscribe(input.chatId!, user.id);
  return { ok: true };
}

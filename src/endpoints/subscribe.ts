import { EndpointError } from "sdk";
import { requireUser, type EndpointContext } from "../lib/guard.ts";
import { subscribePrivately } from "../lib/number.ts";
import { parseTargetNumber } from "../lib/queue.ts";

export default async function (input: { target?: string }, ctx: EndpointContext): Promise<{ ok: true }> {
  const user = requireUser(ctx);
  const target = parseTargetNumber(input.target);
  if (target === null) throw new EndpointError("號碼要在 1001 到 1200 之間", { code: "INVALID_NUMBER" });
  await subscribePrivately(user, target);
  return { ok: true };
}

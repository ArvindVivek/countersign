import type { Gateway } from "@/server/contracts";
import { localGateway } from "./local";
import { swytchcodeGateway } from "./swytchcode";

/** The only way out to money and mail. There is no fallback: if Swytchcode is chosen and does not answer, nothing is sent. */
export const gateway = (): Gateway => (process.env.GATEWAY === "swytchcode" ? swytchcodeGateway : localGateway);

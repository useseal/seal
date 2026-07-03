// Real SDK surface (`gate.require()`, `resume()`, `verifyWebhook()`) lands in task 1.10.
import { SHARED_PACKAGE } from "@sentinel/shared";

export const SDK_PACKAGE = "@sentinel/sdk" as const;
export const SDK_SHARED_DEP = SHARED_PACKAGE;

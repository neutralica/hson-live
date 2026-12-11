import { runtime_for_tree } from "../livetree/runtime/livetree-runtime.js";
import { reflect_existing_document_in_runtime } from "../mirror/mirror.document.js";
import { adopt_exact_existing_document } from "./continuation.adopt.js";
import { capture_continuation_document_root } from "./continuation.common.js";
import { prepare_portable_native_handoff } from "./continuation.portable.js";
import { prepare_hosted_document_internal } from "./continue-hosted-document.js";
import type { HostedContinuationOptions } from "./continue-hosted-document.lazy.js";

/** Explicit transport composition with the chosen Document's linked editing authority. @internal */
export function prepare_explicit_hosted_document(options: HostedContinuationOptions) {
  return prepare_hosted_document_internal(options, {
    prepareProjected(selected) {
      const canonicalRoot = capture_continuation_document_root(selected);
      return {
        adopt: (root, handoff) =>
          adopt_exact_existing_document(canonicalRoot, root, handoff.portableCss, { quads: handoff.quads }),
        prepareNative: (adoption, { portableCss, receivingCss }, assertCurrent) =>
          prepare_portable_native_handoff(adoption, { portableCss, receivingCss, assertCurrent }),
        attach: (adoption, lifecycle) => reflect_existing_document_in_runtime(
          selected, adoption.tree, runtime_for_tree(adoption.tree), { ...lifecycle, ownTreeCallbacks: false }),
      };
    },
  });
}

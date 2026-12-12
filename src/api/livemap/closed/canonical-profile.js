// Both the served module and the issuer consume the same deployment manifest.
// The build provides the browser copy independently of the ignition and feed.
export const COMPILER_REVISION = "5627ea6e92b0ca9a2cb747b77609c414f2541";
const deployedPins = [];

/** @param {string} definition
 * @param {string} document
 * @param {readonly import("../../locus/closed/closed-publication.types.js").ClosedRulePin[]} [pins]
 */
export function matchedPin(definition, document, pins = deployedPins) {
  return pins.find(pin => pin.definition === definition && pin.document === document);
}

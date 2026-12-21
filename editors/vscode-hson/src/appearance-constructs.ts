/** Appearance ownership is independent of TextMate scopes and semantic token IDs. */
export type Context = 'base' | 'document' | 'data';
export type ColonRole = 'attributeQualifier' | 'namespace' | 'specialization' | 'directive'
  | 'selectorFamily' | 'selectorName' | 'bindingDirection' | 'bindingKind' | 'iteratorFirst' | 'iteratorSecond' | 'omittedIteratorSlot'
  | 'destination' | 'nativeOperation' | 'definition' | 'identity';
export type ConstructDefinition = Readonly<{
  label: string;
  example: string;
  help: string;
  family?: Exclude<Context, 'base'>;
  overrides: readonly Exclude<Context, 'base'>[];
  nativeBrackets?: true;
}>;

export const constructs = {
  "element.name": {"label":"Element name","example":"article","help":"Document elements, including quoted names. A Data key, Schema operation and Part invocation have different jobs.","family":"document","overrides":[]},
  "data.member": {"label":"Data member name","example":"product","help":"Object keys, quoted or bare, including nested Event Data. Their containing brackets do not make them tags.","family":"data","overrides":[]},
  "attribute.name": {"label":"Attribute name","example":"title","help":"Document attributes, CSS custom properties and ID or class shorthand. Metadata qualifiers have their own foreground.","family":"document","overrides":[]},
  "attribute.qualifier": {"label":"Attribute qualifier","example":"meta","help":"A namespace or qualifier on an ordinary attribute. Excludes proven directives and argument kinds.","family":"document","overrides":[]},
  "flag.name": {"label":"Element flag","example":"disabled","help":"Bare Document flag. Other grammars have their own options.","family":"document","overrides":[]},
  "value.attributeString": {"label":"Attribute text","example":"intro","help":"A literal attribute value is a useful independent emphasis. Includes equivalent bare text, excludes interpreted operands.","family":"document","overrides":[]},
  "attribute.quotes": {"label":"Attribute quotes","example":"\"intro\"","help":"Both boundaries of an attribute literal. Its interior has its own color.","family":"document","overrides":[]},
  "value.string": {"label":"String text","example":"\"Hi\"","help":"Content strings including plain Document text, Data values and ordinary Event string operands. No implied execution in Data.","overrides":["document","data"]},
  "value.number": {"label":"Number","example":"42","help":"Numeric literals in Data and typed Event scalar operands. A numeric-looking attribute or quoted Data string stays text.","overrides":["data"]},
  "value.boolean": {"label":"Boolean","example":"true","help":"Data and recognized Event booleans. A Document flag is an attribute, even when spelled true.","overrides":["data"]},
  "value.null": {"label":"Null","example":"null","help":"A Data null, including a nested Data operand. It is distinct from false and an absent value.","family":"data","overrides":[]},
  "string.quotes": {"label":"String quotes","example":"\"Hi\"","help":"One style for both ends. Applies to quoted names, exact keys, content strings and quoted operands. Ordinary attributes have their own quote control.","overrides":["document","data"]},
  "escape.character": {"label":"String escape","example":"backslash and n","help":"An escape inside a supported string. Use mapped HSON source, leave host escapes to the host.","overrides":["document","data"]},
  "invalid.character": {"label":"Invalid escape","example":"backslash and q","help":"A recognized malformed escape during editing. Keep independent of the diagnostic underline.","overrides":["document","data"]},
  "comment.line": {"label":"Line comment","example":"// note","help":"Marker and comment text together in HSON regions where comments are legal.","overrides":["document","data"]},
  "structure.angle": {"label":"Angle delimiters","example":"< >","help":"Structural pair across objects, elements and declarations. Excludes literal angle text.","overrides":["document","data"],"nativeBrackets":true},
  "structure.elementEnd": {"label":"Element closing slash","example":"/>","help":"The slash signals Document closure and helps distinguish the two completion forms. The angle stays with the pair.","family":"document","overrides":[]},
  "structure.array": {"label":"Array delimiters","example":"[ ] or « »","help":"Same Data sequence, either spelling. A maintained path is not an array.","family":"data","overrides":[],"nativeBrackets":true},
  "structure.application": {"label":"Application parentheses","example":"( )","help":"The parentheses introducing executable or native operation arguments.","overrides":[]},
  "structure.attachment": {"label":"Attachment braces","example":"{ }","help":"The braces attaching a governed operand to an element header.","overrides":["document"]},
  "structure.emptyContent": {"label":"Empty-content marker","example":"..","help":"An explicit end to a declaration header with empty content.","overrides":[]},
  "structure.separator": {"label":"Comma","example":",","help":"Comma between authored values. Excludes commas inside strings or host expressions.","family":"data","overrides":[]},
  "punctuation.assignment": {"label":"Assignment sign","example":"=","help":"One assignment operation across attributes, arguments, Query locals and Schema constraints.","overrides":["document"]},
  "punctuation.qualifier": {"label":"Colon","example":":","help":"Colon across declarations, directives, selectors, bindings, destinations and ordinary qualifiers.","overrides":["document"]},
  "declaration.prefix": {"label":"Declaration namespace","example":"hson","help":"The reserved namespace of Event, Query, Schema and Part declarations.","overrides":[]},
  "event.head": {"label":"Event declaration name","example":"event","help":"Only the recognized Event head after the prefix.","overrides":[]},
  "query.head": {"label":"Query declaration name","example":"query","help":"Only the recognized Query head. Never share a primitive-value color.","overrides":[]},
  "schema.declaration": {"label":"Schema declaration name","example":"schema","help":"Same word for both subjects. No relation to the Part marker.","overrides":[]},
  "schema.subject": {"label":"Schema specialization","example":"document or data","help":"The subject of a Schema declaration.","overrides":[]},
  "schema.operation": {"label":"Schema operation","example":"number, oneof, join","help":"Schema operations and declaration keywords.","overrides":[]},
  "schema.definitionQualifier": {"label":"Schema Definition Qualifier","example":"def","help":"Introduces a named Schema definition. Initially follows Attribute qualifier.","overrides":[]},
  "schema.definition": {"label":"Schema definition name","example":"Age in def:Age","help":"The governed name in a definition clause. Distinguish definitions from uses and Part Library names.","overrides":[]},
  "schema.reference": {"label":"Schema reference","example":"^{Age}","help":"Schema definition reference. A resolved name borrows the definition foreground.","overrides":[]},
  "schema.member": {"label":"Schema member name","example":"'age'","help":"The member being described by a Schema. Does not style the actual Data or an attribute.","overrides":[]},
  "schema.constraint": {"label":"Schema constraint","example":"min, int","help":"Constraint names including bare ones. Excludes Part control attributes.","overrides":[]},
  "schema.modifier": {"label":"Schema modifier","example":"any","help":"Schema modifiers such as the Document any form. Excludes Document flags.","overrides":[]},
  "schema.operand": {"label":"Schema operand","example":"\"0\"","help":"A constraint or literal operand after excluding references. Respect complete ranges and contained escapes.","overrides":[]},
  "part.declaration": {"label":"Part marker name","example":"part in hson:part","help":"The existing Document marker, distinct from declaration heads and the invocation tag.","family":"document","overrides":[]},
  "identity.prefix": {"label":"QUAD marker","example":"@","help":"One marker for a legal authored QUAD. Never present a generated runtime identifier as an alternative.","family":"document","overrides":[]},
  "identity.quad": {"label":"QUAD name","example":"deck","help":"The authored name following the marker. Separate from reference addresses.","family":"document","overrides":[]},
  "part.invocation": {"label":"Part invocation","example":"hson-part","help":"Reserved invocation element name as a whole. It has no colon prefix.","family":"document","overrides":[]},
  "part.systemAttribute.name": {"label":"Part control attribute","example":"lib, at","help":"Part selection fields. Values are separate coordinates.","family":"document","overrides":[]},
  "part.selector.library": {"label":"Part Library name","example":"cards","help":"Library coordinate in a selector, including qualified at.","family":"document","overrides":[]},
  "part.selector.member": {"label":"Part selector member","example":"slide","help":"The selected Part. Distinct from a reference path or an Action key.","family":"document","overrides":[]},
  "part.selector.separator": {"label":"Part coordinate slash","example":"cards/slide","help":"Slash between coordinates. Preserve independent selector emphasis.","family":"document","overrides":[]},
  "part.directive": {"label":"Part directive name","example":"optional","help":"The name of a governed Part directive.","family":"document","overrides":[]},
  "part.directivePrefix": {"label":"Part directive prefix","example":"part","help":"The prefix of a governed Part directive.","overrides":[],"family":"document"},
  "part.receivingArgument": {"label":"Part input name","example":"row in data:row","help":"Declaration of a receiving local. Resolved reads borrow this foreground.","family":"document","overrides":[]},
  "argument.name": {"label":"Argument name","example":"id in id:num","help":"Name of a sent argument or an initialized lexical binding. Resolved reads of the binding borrow this foreground.","overrides":["document"]},
  "binding.kind": {"label":"Binding kind","example":"data, num, str","help":"A proven kind on a Part input, sent argument, Query local or Event argument. Keep identical kind semantics together.","overrides":["document"]},
  "iteration.keyword": {"label":"Iterator keyword","example":"for, per","help":"An iterator directive, including for in Query pick. Only the forms accepted by that grammar apply.","overrides":["document"]},
  "iteration.name": {"label":"Iterator binding","example":"row, ix","help":"Declared aliases of an iterator, including an index. Resolved reads of the alias borrow this foreground.","overrides":["document"]},
  "query.binding": {"label":"Query local name","example":"slides","help":"Local declaration in the Query header. Resolved reads of this binding use the same color.","overrides":[]},
  "query.operation": {"label":"Query operation","example":"pick","help":"The operation that selects a result from the Query iterator.","overrides":[]},
  "query.condition": {"label":"Query condition","example":"where","help":"The keyword that introduces the Query predicate.","overrides":[]},
  "query.operator": {"label":"Comparison and fallback operators","example":"IS, OR","help":"Predicate comparison and maintained fallback keywords.","overrides":[]},
  "query.predicate": {"label":"Query predicate braces","example":"{^{ix} IS ^{current}}","help":"The enclosing pair only. These delimit a predicate, not a reference or an attribute string.","overrides":[]},
  "reference.local.marker": {"label":"Local reference marker","example":"^","help":"Same lookup form in Documents, Queries and Events, including native lookups. No role inside a literal Data string.","overrides":["document"]},
  "reference.incoming.marker": {"label":"Incoming reference marker","example":"%","help":"Incoming operand in Parts and Event arguments. Direction is semantically significant.","overrides":["document"]},
  "reference.maintained.marker": {"label":"Maintained reference marker","example":"? before {","help":"A maintained read in a Query or supported Document position. Different from optional traversal.","overrides":["document"]},
  "reference.local.content": {"label":"Local reference root","example":"row","help":"Local name at a reference. Queries use the declaration color when the binding is resolved.","overrides":["document"]},
  "reference.incoming.content": {"label":"Incoming reference root","example":"record","help":"Incoming name at a reference use. Distinct from the local binding that receives it.","overrides":["document"]},
  "reference.member": {"label":"Reference path member","example":"title","help":"A named property on a supported incoming or local reference. Keep decoded path members distinct from native Event fields.","overrides":["document"]},
  "reference.separator": {"label":"Path traversal dot","example":".","help":"Dot introducing a lexical or native path step. A colon introducing an operation keeps the ordinary colon foreground.","overrides":["document"]},
  "reference.braces": {"label":"Reference braces","example":"{ }","help":"The two outer reference boundaries for local, incoming and maintained reads.","overrides":["document"]},
  "reference.selector": {"label":"Exact-key text","example":"a b in ^{row.\"a b\"}","help":"The key selected by a quoted path step. Quotes and escapes have independent ownership.","overrides":["document"]},
  "reference.index": {"label":"Numeric path step","example":"0 in ^{row.0}","help":"The number in a numeric path step, independent of its traversal dot.","overrides":["document"]},
  "reference.optional": {"label":"Optional reference marker","example":"? after a member","help":"Optionality at a proven reference position, including in Events. No new optional grammar.","overrides":["document"]},
  "reference.address": {"label":"Maintained address","example":"deckData","help":"The authored resource address, kept whole. Excludes ordinary tags and runtime identities.","overrides":["document"]},
  "reference.path": {"label":"Maintained path","example":"slides.0","help":"Named steps in a maintained read. Dots, exact keys and numeric steps use the shared path controls.","overrides":["document"]},
  "reference.pathDelimiters": {"label":"Maintained path guillemets","example":"« »","help":"The pair framing that path. Separate from array syntax and outer braces.","overrides":["document"]},
  "event.selectorDomain": {"label":"Event selector keyword","example":"on","help":"Identifies an Event trigger.","overrides":[]},
  "event.selectorFamily": {"label":"Event selector family","example":"key","help":"A qualifier before the final name of a compound Event selector.","overrides":[]},
  "event.selectorName": {"label":"Event selector name","example":"down, click","help":"The last component of an Event selector, or its sole name.","overrides":[]},
  "event.destinationDomain": {"label":"Executable destination","example":"host, local","help":"The host or local destination of an executable application.","overrides":[]},
  "event.actionDelimiter": {"label":"Action reference braces","example":"{host:save()}","help":"The opening and closing braces of a primary or outcome Action reference.","overrides":[]},
  "event.action": {"label":"Action name","example":"deck-move","help":"The executable identifier in an Event Action reference.","overrides":[]},
  "executable.name": {"label":"Maintained executable name","example":"DISTANCE","help":"The executable identifier in a maintained application.","overrides":[]},
  "event.option": {"label":"Listener option","example":"once","help":"Behavioral Event option. No fallback to a Document flag.","overrides":[]},
  "event.nativeRoot": {"label":"Native Event root","example":"pointer","help":"Recognized native Event object in a valid lookup position.","overrides":[]},
  "event.nativeProperty": {"label":"Native Event property","example":"clientX","help":"A field selected on that object, regardless of result type.","overrides":[]},
  "event.operation": {"label":"FormData operation","example":"get","help":"The FormData operation name. Application parentheses and field contents have their own foregrounds.","overrides":[]},
  "event.field": {"label":"FormData field name","example":"email","help":"A field-name operand. Preserve its meaningful distinction from prose.","overrides":[]},
  "event.dataPunctuation": {"label":"Event Data braces","example":"{<label null>}","help":"Outer braces introducing an embedded Data value. Inside them the Data construct rules apply.","overrides":[]},
} as const satisfies Record<string, ConstructDefinition>;

export type Construct = keyof typeof constructs;
export const constructIds = Object.keys(constructs).filter(isConstruct);
export function isConstruct(value: unknown): value is Construct {
  return typeof value === 'string' && Object.hasOwn(constructs, value);
}

export function constructContext(id: Construct, context: Context): Context {
  const definition: ConstructDefinition = constructs[id];
  return definition.family ?? (definition.overrides.length ? context : 'base');
}

export function allowsOverride(id: Construct, context: Context): boolean {
  const definition: ConstructDefinition = constructs[id];
  return context !== 'base' && definition.overrides.includes(context);
}

import { Hson } from "hson-live";

export const AnyDataSchema = Hson.schema`<hson:schema:data <root <any>>>`;

export const UserSchema = Hson.schema`
  <hson:schema:data <
  root <
      'name' <string>
      'nickname' optional <string>
      'score' <number>
      'age' <number int min=0 under=130>
      'percent' <number min=0 max=100>
      'code' <string len=4 prefix="ID" contains="-" suffix="7">
      'key' <string len=3 alphabet="abc">
      'status' "ready"
      'phase' <oneof ["lobby", "ready", "playing", "finished"]>
      'turn' <oneof ["player1", "player2", <null>]>
      'zero' 0
      'negativeZero' -0
      'signedZeroChoice' <oneof [0, -0]>
      'flags' <array unique minlen=1 maxlen=3 <boolean>>
      'pair' <tuple [<string>, <number>]>
      'account' <oneof [<
          'kind' "user"
          'handle' <string>
        >, <
          'kind' "admin"
          'level' <number>
        >]>
    >
>>
`;

export const BlockSchema = Hson.schema`<hson:schema:data <
  def:Paragraph <
      'kind' "paragraph"
      'text' <string>
    >
  def:Heading <
      'kind' "heading"
      'text' <string>
    >
  def:Code <
      'kind' "code"
      'language' optional <string>
      'source' <string>
    >
  def:List <
      'kind' "list"
      'items' <array <string>>
    >
  def:Block <oneof [^{Paragraph}, ^{Heading}, ^{Code}, ^{List}]>
  root <'blocks' <array ^{Block}>>
>>`;

export const TreeSchema = Hson.schema`
  <hson:schema:data <
  def:Age <number int min=0>
  def:Tree <
        'value' <string>
        'age' ^{Age}
        'children' <array ^{Tree}>
      >
  root ^{Tree}
>>
`;

export const ReuseSchema = Hson.schema`
  <hson:schema:data <
  def:Left <'value' <string>>
  def:Right <'value' <string>>
  root <
      'left' ^{Left}
      'right' ^{Right}
      'again' ^{Left}
    >
>>
`;

export const InteractionFieldsSchema = Hson.schema`
  <hson:schema:data <root <'args' <any> 'payload' <any>>>>
`;

export const RelationalUniqueSchema = Hson.schema`
  <hson:schema:data <
  root <'cells' <array unique={<
  by "position"
  cases «
    «
      "top-left",
      «
        "TL"
      »
    »,
    «
      "top-right",
      «
        "TR"
      »
    »,
    «
      "top-half",
      «
        "TL",
        "TR"
      »
    »
  »
>} <
          'position' <string>
          'body' <string>
        >>>
>>
`;

export const SameShapeOneSchema = Hson.schema`<hson:schema:data <root <'name' <string>>>>`;
export const SameShapeTwoSchema = Hson.schema`<hson:schema:data <root <'name' <string>>>>`;

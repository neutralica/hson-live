// Copied from hson-deck/src/schema/schema.ts for permanent public capability acceptance.
import { Hson, type HsonFromSchema } from "hson-live";

export const DeckSchema = Hson.schema`
<hson:schema:data <
  def:Paragraph <
      'kind' "paragraph"
      'content' <string>
    >
  def:Heading <
      'kind' "heading"
      'content' <string>
    >
  def:Code <
      'kind' "code"
      'language' optional <oneof ["json", "html", "hson"]>
      'content' <string>
    >
  def:List <
      'kind' "list"
      'language' optional <string>
      'content' <string>
    >
  def:Block <oneof [^{Paragraph}, ^{Heading}, ^{Code}, ^{List}]>
  def:Column <array ^{Block}>
  def:Slide <
      'id' <string>
      'title' optional <string>
      'subtitle' optional <string>
      'column1' ^{Column}
      'column2' optional ^{Column}
      'column3' optional ^{Column}
      'footer' optional <string>
    >
  root <'slides' <array ^{Slide}>>
>>
`;


export type Deck = HsonFromSchema<typeof DeckSchema>

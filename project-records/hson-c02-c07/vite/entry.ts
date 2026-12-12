import { Hson, hsonLiveMap, hsonLiveTree } from "hson-live";
import { hsonLiveTree as direct } from "hson-live/livetree";
export { Hson, hsonLiveTree, direct };
export const schema = Hson.schema`<hson:schema:data <number>>`;
export const accept = (schema) => hsonLiveMap.create({ item: { json: 1, schema } }).data.must("item").snap();

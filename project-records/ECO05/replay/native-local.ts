import { hsonLiveMap, hsonLiveTree } from "hson-live";
import recipes from "./src/data/all-recipes.data.hson?raw";
import { unitSchema } from "./src/schema/recipe-schema.js";
import { components } from "./src/markup/parts.js";

const locus = hsonLiveMap.locus.create({
  recipes: {hson:recipes, access:"shared", schema:unitSchema},
  components: {parts:components}, unrelated: {json:{value:0}, access:"shared"},
});
await locus.admit({page:{document:locus.parts.components.frame.write(),access:"shared"}});
const page = locus.doc.must("page");
const tree = hsonLiveTree.attach(page, {mount:document.querySelector("#mount")!});
const root = tree.dom.el();
const read = () => [...root.querySelectorAll("body > ul *")];
let elements = read(), text = elements.map(node => node.firstChild);
if (elements.length < 5000) throw new Error("Incomplete Canon catalogue");
const records: MutationRecord[] = [];
const observer = new MutationObserver(entries => records.push(...entries));
observer.observe(root, {subtree:true, childList:true, characterData:true, attributes:true});

Object.assign(globalThis, {canonLocal: async (operation: string) => {
  let accepted = true, error;
  try {
    const recipes = locus.data.must("recipes");
    if (operation === "unrelated") await locus.data.must("unrelated").at(["value"]).set(1);
    else if (operation === "nested") await recipes.at([0,"subs",0,"amount"]).set(101);
    else await recipes.at([0,"name"]).set(operation === "rejected" ? 42 : "ECO03 brine");
  } catch (cause) { accepted=false; error=String(cause); }
  await new Promise(requestAnimationFrame);
  const nodes = read();
  const content = root.querySelector("body > ul")!.textContent!;
  const mutations = records.splice(0).concat(observer.takeRecords()).map(record =>
    [record.type, record.target.nodeName, record.attributeName, record.addedNodes.length, record.removedNodes.length]);
  const sample = {operation, accepted, error, revision:locus.rev, realized:tree.realization,
    elements:nodes.length, sameElements:nodes.filter((node,index) => node === elements[index]).length,
    sameFirstChild:nodes.filter((node,index) => node.firstChild === text[index]).length, content, mutations};
  elements = nodes;
  text = nodes.map(node => node.firstChild);
  return sample;
}});

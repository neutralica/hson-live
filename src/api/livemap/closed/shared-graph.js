// LiveMap owns operand planning and path transformation. The closed receiver
// exposes the checked endpoints in the shape consumed by its resource adapters.
import { capture_parsed_hson_graph } from "../../../internal/exact-node-qualification.js";
import { is_Node,is_ordinary_element_node } from "../../../core/node-guards.js";
import { normalize_document_root } from "../livemap.document.js";
import { prepare_document_graph_operation } from "../livemap.document.mutation.js";
import { build_livemap_document_identity_overlay } from "../livemap.document.identity.js";
import { document_path_effect_for_graph_operation,map_document_operation_path } from "../livemap.document.path.js";
import { requireFact,resolveAt } from "./verifier-core.js";

// This profile admits portable roots and carries runtime identity separately.
// Its exact operands cannot add a runtime QUID to the graph planner's overlay.
let emptyOverlay;
export function prepareSharedGraph(root, operation, metrics) {
  metrics.graphOperations++;
  if (operation.op==="replace-root") {
    requireFact(operation.mode==="document","Unexpected root mode");
    const next=normalize_document_root(capture_parsed_hson_graph(operation.root,"Closed Document replacement",false));
    return {predecessor:root,root:next,operation,owners:[{path:[],before:root,after:next}],mapPath:()=>undefined};
  }
  requireFact(operation.target.kind==="path"&&Object.keys(operation.target).length===2,"Portable path-only target");
  emptyOverlay??=build_livemap_document_identity_overlay(root,"document");
  const prepared=prepare_document_graph_operation(root,"document",operation,emptyOverlay);
  const next=prepared.root, op=prepared.operation, path=op.target.path;
  const at=(before,after=before)=>({path:before,afterPath:after,before:resolveAt(root,before),after:resolveAt(next,after)});
  const owners=[at(path)];
  for(let length=path.length-1; length>=0&&!is_ordinary_element_node(owners[0].before); length--) {
    const parent=path.slice(0,length);
    if(is_ordinary_element_node(resolveAt(root,parent))) { owners.push(at(parent)); break; }
  }
  if(op.op==="replace-content")for(const {source,destination} of op.lineage??[]) {
    const slot=[...path,op.index];
    owners.push(at([...slot,...source],[...slot,...destination]));
  }
  const effect=document_path_effect_for_graph_operation(op);
  return {predecessor:root,root:next,operation:op,owners,mapPath:(where,reverse=false,lineage=true)=>
    map_document_operation_path(where,effect,lineage&&op.op==="replace-content"?op.lineage:undefined,reverse)};
}

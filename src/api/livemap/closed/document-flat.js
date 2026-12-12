// Flat authored and disposable subjects survive only by operation correspondence.
// Revalidate CSS demand/subject ownership and normalize disposable names by destination.
import {canonical_flat_correspondence} from "../livemap.document.flat-effects.js";
export function movedFlatSubjects(subjects,steps){
  return subjects.flatMap(subject=>{
    let path=subject.path;
    for(const step of steps){path=step.mapPath(path);if(!path)return [];}
    return [{...subject,path}];
  });
}
export function inducedFlat(before,root,steps){
  return canonical_flat_correspondence(root,before.css,movedFlatSubjects(before.subjects,steps));
}

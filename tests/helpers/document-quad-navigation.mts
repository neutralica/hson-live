/** Shared authored occurrence topology for raw and governed QUAD navigation. */
export const quad_invocation = (name: string, member = "nav") => `<hson-part @:${name} lib=parts lib:at=${member}/>`;
export function quad_navigation_definitions(body: string) {
  const part = (document: string) => ({ document });
  return { parts: { parts: {
    leaf: part('<hson:part:aside @:root <span @:label "Leaf"/>/>'),
    nav: part('<hson:part:nav @:root <div @:wrap <button @:buttonOne "One"/>/> <hson-part @:inner lib:at=leaf/>/>'),
    outer: part('<hson:part:section <hson-part @:nav lib:at=nav/>/>'),
    anonymous: part('<hson:part:section <hson-part lib:at=nav/>/>'),
    ambiguous: part('<hson:part:section <hson-part lib:at=nav/><hson-part lib:at=nav/>/>'),
    shadow: part('<hson:part:section <button @:buttonOne "Local"/> <hson-part lib:at=nav/>/>'),
  } }, page: { document: `<main @:page ${body}/>` } };
}

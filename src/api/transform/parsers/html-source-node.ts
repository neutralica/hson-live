import { ElementType, type parseDocument } from "htmlparser2";

export type HtmlSourceNode = ReturnType<typeof parseDocument>["children"][number];
export type HtmlSourceElement = Extract<HtmlSourceNode, { type: typeof ElementType.Tag | typeof ElementType.Script | typeof ElementType.Style }>;
type HtmlSourceText = Extract<HtmlSourceNode, { type: typeof ElementType.Text }>;
type HtmlSourceComment = Extract<HtmlSourceNode, { type: typeof ElementType.Comment }>;

export function isTag(node: HtmlSourceNode): node is HtmlSourceElement {
  return ElementType.isTag(node);
}

export function isText(node: HtmlSourceNode): node is HtmlSourceText {
  return node.type === ElementType.Text;
}

export function isComment(node: HtmlSourceNode): node is HtmlSourceComment {
  return node.type === ElementType.Comment;
}

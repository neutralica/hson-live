import { graft as adoptGraft } from "../../src/api/livetree/creation/graft.ts";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function refuses(run, message) {
  try { run(); }
  catch (error) {
    if (!message.test(error.message)) throw error;
    return;
  }
  throw new Error("Native custody operation reported success.");
}

function graft(owner, tag, html) {
  const native = owner.createElement(tag);
  native.innerHTML = html;
  owner.body.append(native);
  const tree = adoptGraft(native);
  return { tree, native };
}

function exerciseCustody(owner) {
  for (const populated of [false, true]) {
    const source = graft(owner, "section", "prefix<button><i>é</i></button>suffix");
    const target = graft(owner, "aside", populated ? "<b>peer</b>" : "");
    const before = Array.from(source.native.childNodes);
    const button = source.tree.find.must.byTag("button");
    const native = button.dom.must.el();
    const text = native.firstChild.firstChild;
    const quid = button.quid;
    let clicks = 0;
    button.listen.onClick(() => clicks++);
    try {
      const content = source.tree.detachContents();
      check(!native.isConnected && source.native.childNodes.length === 0, "detachContents leaves no live native roots");
      const insert = target.native.insertBefore;
      let writes = 0;
      target.native.insertBefore = function (node, anchor) {
        const inserted = insert.call(this, node, anchor);
        if (++writes === 2) throw new Error("injected transfer failure");
        return inserted;
      };
      try { refuses(() => content.appendTo(target.tree), /injected transfer failure/); }
      finally { target.native.insertBefore = insert; }
      check(!content.isAttached && before.every(node => node.parentNode === null)
        && target.native.childNodes.length === Number(populated), "failed transfer preserves exact custody and retry");
      content.appendTo(target.tree);
      check(content.isAttached && before.every((node, i) => target.native.childNodes[i + Number(populated)] === node),
        "exact mixed content reached the receiver");
      check(button.dom.must.el() === native && button.quid === quid && native.firstChild.firstChild === text,
        "transfer preserves element, text and QUID");
      native.click();
      check(clicks === 1, "retained listener remains active");
    } finally { source.tree.remove(); target.tree.remove(); }
  }

  for (const operation of ["detach", "remove"]) {
    const { tree, native } = graft(owner, "article", "<i><u>é</u></i><strong>survives</strong>");
    const child = tree.find.must.byTag("i");
    const branch = child.dom.must.el(), text = branch.firstChild.firstChild;
    const peer = native.lastChild;
    try {
      child[operation]();
      check(branch.parentNode === null && native.firstChild === peer, "retiring a grafted branch preserves its sibling");
      if (operation === "detach") {
        tree.append(child);
        check(peer.nextSibling === branch && branch.firstChild.firstChild === text, "detach retains exact grafted text on reattach");
      } else check(child.isDisposed, "remove retires the LiveTree subject");
    } finally { tree.remove(); }
  }

  const { tree, native } = graft(owner, "section", "<div contenteditable='true'></div>");
  const editor = tree.find.must.byTag("div"), content = editor.dom.must.el();
  try {
    const foreign = graft(owner, "small", "independent");
    content.append(foreign.native);
    try {
      refuses(() => editor.remove(), /independently mapped/);
      refuses(() => tree.detach(), /independently mapped/);
      refuses(() => tree.empty(), /independently mapped/);
      check(foreign.native.parentNode === content && foreign.native.isConnected && foreign.tree.dom.must.el() === foreign.native,
        "refusal retains another LiveTree and its native placement");
    } finally { foreign.tree.remove(); }
    content.append(owner.createTextNode("local draft"));
    editor.remove();
    check(editor.isDisposed && content.parentNode === null, "edited leaf retires with its local draft");

    const remove = native.remove;
    const parent = native.parentNode;
    const peer = graft(owner, "small", "independent");
    const parking = owner.createElement("aside");
    owner.body.append(parking);
    native.remove = () => { parent.appendChild(peer.native); };
    try {
      for (const operation of ["detach", "remove"]) {
        parking.appendChild(peer.native);
        refuses(() => tree[operation](), /did not detach/);
        check(native.parentNode === parent && !tree.isDisposed, "a lying native method cannot report success or release ownership");
        check(peer.native.parentNode === parent && peer.tree.dom.must.el() === peer.native,
          "compensation preserves the reentrant placement of a separate LiveTree");
      }
    } finally {
      native.remove = remove;
      peer.tree.remove();
      parking.remove();
    }
    check(tree.detach() === 1 && tree.detach() === 0 && native.parentNode === null, "detach results describe native removal");
  } finally { tree.remove(); }
  return true;
}

export function standaloneNativeCustody() {
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  try { return exerciseCustody(frame.contentDocument); }
  finally { frame.remove(); }
}

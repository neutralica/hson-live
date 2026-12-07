import { continue_hosted_document, hsonLiveMap } from 'hson-live';

const root = document.documentElement;
const originalInput = document.querySelector('#left input');
const originalLeft = document.querySelector('#left');
const leftOrder = () => [...document.querySelectorAll('body > section')].map(section => section.id);
const ownedStyles = () => [...document.querySelectorAll('style[data-hson-managed-document-css]')];
const originalStyles = ownedStyles();
const colors = () => ['left', 'right'].map(id => getComputedStyle(document.querySelector('#' + id + ' span')).color);
const beforeColors = colors();
const { now, credential } = await fetch('/setup').then(response => response.json());
const endpoint = new URL('/_hson', location.href).href;
const connect = () => hsonLiveMap.echo.transport.http({ endpoint });
let http = connect(), notify, stop;
const feeds = [], failures = [];
const transport = {
  operations: { submit: (...args) => http.operations.submit(...args) },
  attachment: { observe(listener) {
    notify = listener;
    stop = http.attachment.observe(listener);
    return () => stop();
  } },
  synchronization: { open(request, observer, options) {
    const types = [];
    feeds.push(types);
    return http.synchronization.open(request, { ...observer, onOutput(output) {
      types.push(output.type);
      return observer.onOutput(output);
    } }, options);
  } },
  dispose: () => http.dispose(),
};
const continuation = await continue_hosted_document({
  now, credential, root, transport, interactions: { onFailure: failure => failures.push(failure.phase) },
});
const local = continuation.echo.data.must('draft');
const draft = local.at(['value']);
draft.set(23);
const firstSubject = continuation.map.q('left').q('label');
let trusted = false;
originalInput.addEventListener('input', event => { trusted = event.isTrusted; }, { once: true });

function snapshot() {
  const styles = ownedStyles();
  return {
    rootRetained: continuation.tree.dom.el() === root,
    connected: continuation.echo.session.status,
    mirror: continuation.mirror.status,
    revision: continuation.echo.sync.appliedRev,
    value: root.getAttribute('data-value'),
    title: root.title,
    order: leftOrder(),
    colors: colors(),
    beforeColors,
    originalLeft: document.querySelector('#left') === originalLeft,
    originalInput: document.querySelector('#left input') === originalInput,
    originalStyleOrder: styles.length === originalStyles.length &&
      styles.every((style, index) => style === originalStyles[index]),
    styleCount: styles.length,
    styleTexts: styles.map(style => style.textContent),
    stylePlacement: styles.every((style, index) => style.parentNode === document.head &&
      (index === 0 || styles[index - 1].nextSibling === style)),
    draftSource: local.source,
    draft: draft.snap(),
    localStillIndependent: continuation.echo.data.must('draft').snap(['value']) === draft.snap(),
    firstSubjectActive: firstSubject.active,
    currentSubjectActive: continuation.map.q('left')?.q('label')?.active,
    trusted, feeds, failures,
  };
}

export {
  snapshot,
  draft,
};
export function disconnect() {
  stop();
  http.dispose();
  notify({ kind: 'observation-interrupted' });
  return snapshot();
}
export async function reconnect() {
  http = connect();
  stop = http.attachment.observe(notify);
  await continuation.echo.session.reattach();
  return snapshot();
}
export function dispose() {
  continuation.dispose();
  return { mirror: continuation.mirror.status, managedStyles: ownedStyles().length };
}

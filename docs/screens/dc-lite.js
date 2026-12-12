// dc-lite: a tiny renderer for the Rally design screens.
// Supports {{ path }} holes in text and attributes, <sc-for list as>, <sc-if value>,
// on* event bindings, <helmet> head content, and a component class with state/setState.
(function () {
  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(patch) { Object.assign(this.state, patch); render(); }
  }

  const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  const WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  let root, template, comp;

  function lookup(scope, path) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), scope);
  }
  function fill(str, scope) {
    return str.replace(HOLE, (_, p) => { const v = lookup(scope, p); return v == null ? '' : String(v); });
  }

  function walk(node, scope) {
    if (node.nodeType === 3) { if (node.nodeValue.includes('{{')) node.nodeValue = fill(node.nodeValue, scope); return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    if (tag === 'sc-for' || tag === 'sc-if') {
      const frag = document.createDocumentFragment();
      const expand = (s) => {
        const box = node.cloneNode(true);
        [...box.childNodes].forEach((c) => walk(c, s));
        while (box.firstChild) frag.appendChild(box.firstChild);
      };
      if (tag === 'sc-for') {
        const list = lookup(scope, (node.getAttribute('list').match(WHOLE) || [])[1]) || [];
        const as = node.getAttribute('as');
        list.forEach((item) => expand(Object.assign({}, scope, { [as]: item })));
      } else if (lookup(scope, (node.getAttribute('value').match(WHOLE) || [])[1])) {
        expand(scope);
      }
      node.replaceWith(frag);
      return;
    }
    for (const attr of [...node.attributes]) {
      if (!attr.value.includes('{{') && !attr.name.startsWith('hint-')) continue;
      if (attr.name.startsWith('hint-')) { node.removeAttribute(attr.name); continue; }
      const m = attr.value.match(WHOLE);
      if (attr.name.startsWith('on') && m) {
        node.removeAttribute(attr.name);
        const fn = lookup(scope, m[1]);
        if (typeof fn === 'function') node.addEventListener(attr.name.slice(2), fn);
      } else {
        node.setAttribute(attr.name, fill(attr.value, scope));
      }
    }
    [...node.childNodes].forEach((c) => walk(c, scope));
  }

  function render() {
    const vals = comp.renderVals();
    const t = document.createElement('template');
    t.innerHTML = template;
    const frag = document.importNode(t.content, true);
    [...frag.childNodes].forEach((c) => walk(c, vals));
    root.replaceChildren(frag);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const x = document.querySelector('x-dc');
    const helmet = x.querySelector('helmet');
    if (helmet) { [...helmet.childNodes].forEach((c) => document.head.appendChild(c)); helmet.remove(); }
    template = x.innerHTML;
    root = document.createElement('div');
    root.className = 'dc-root';
    x.replaceWith(root);
    const code = document.querySelector('script[data-dc-script]').textContent;
    const Component = new Function('DCLogic', code + '\nreturn Component;')(DCLogic);
    comp = new Component({});
    render();
    if (comp.componentDidMount) comp.componentDidMount();
  });
})();

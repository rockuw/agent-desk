// Shared marked setup for the chat and the /doc viewer (load right after marked).
marked.setOptions({ gfm: true, breaks: true });
// GFM single-tilde strikethrough mangles technical prose: the "~" in "~59×"
// pairs with the "~" in "444~468" and strikes everything between. Require ~~
// so approximations and ranges render literally; real ~~strikethrough~~ still works.
(function () {
  const origDel = marked.Tokenizer.prototype.del;
  marked.use({ tokenizer: {
    del(src, tokens, prevChar) {
      if (!src.startsWith('~~')) return; // undefined (not false): single ~ stays literal
      return origDel.call(this, src, tokens, prevChar);
    },
  }});
})();
// Mermaid diagrams: ```mermaid blocks render to SVG after sanitization.
// mermaid generates the SVG from plain text, so its output bypasses
// DOMPurify (which would strip SVG); the source text was sanitized upstream.
if (typeof mermaid !== 'undefined') {
  mermaid.initialize({
    startOnLoad: false,
    theme: 'base',
    securityLevel: 'strict',
    fontFamily: "'Space Grotesk', 'PingFang SC', 'Microsoft YaHei', sans-serif",
    themeVariables: {
      primaryColor: '#fffaef', primaryBorderColor: '#141111', primaryTextColor: '#141111',
      lineColor: '#141111', secondaryColor: '#ffd440', tertiaryColor: '#f5edda',
      noteBkgColor: '#ffd440', noteBorderColor: '#141111',
    },
  });
}
let mmdSeq = 0;
// Call on the LIVE node after markdown lands: async render replaces the
// code block in place. Invalid/incomplete diagrams keep the code fallback.
function renderMermaidIn(root) {
  if (typeof mermaid === 'undefined' || !root) return;
  root.querySelectorAll('pre > code.language-mermaid').forEach(code => {
    const pre = code.parentElement;
    const wrap = code.closest('.codeblock');
    const src = code.textContent;
    mermaid.render('mmd' + (mmdSeq++), src).then(r => {
      const box = document.createElement('div');
      box.className = 'mermaid-diagram';
      box.innerHTML = r.svg;
      // keep the codeblock chrome (lang head + copy) in chat; copy the source
      pre.replaceWith(box);
      const btn = wrap && wrap.querySelector('.codeblock-copy');
      if (btn && typeof copyText === 'function') btn.onclick = () => copyText(src, btn);
    }).catch(() => {});
  });
}
// LaTeX math via KaTeX: $$…$$ display blocks, $…$ inline. Inline delimiters
// must not hug whitespace so currency like "$5 和 $10" stays literal.
if (typeof katex !== 'undefined') {
  marked.use({
    extensions: [
      {
        name: 'mathBlock', level: 'block',
        start(src) { return src.indexOf('$$'); },
        tokenizer(src) {
          const m = /^\$\$([\s\S]+?)\$\$/.exec(src);
          if (m) return { type: 'mathBlock', raw: m[0], text: m[1].trim() };
        },
        renderer(token) {
          return katex.renderToString(token.text, { displayMode: true, throwOnError: false });
        },
      },
      {
        name: 'mathInline', level: 'inline',
        start(src) { return src.indexOf('$'); },
        tokenizer(src) {
          const m = /^\$(?!\s)((?:\\.|[^$\\\n])*?[^\s$])\$/.exec(src);
          if (m) return { type: 'mathInline', raw: m[0], text: m[1] };
        },
        renderer(token) {
          return katex.renderToString(token.text, { displayMode: false, throwOnError: false });
        },
      },
    ],
  });
}

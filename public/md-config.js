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
// The 3MB bundle is lazy-loaded on the first mermaid block, not at page load.
function initMermaid() {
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
let mermaidPromise = null;
function ensureMermaid() {
  if (typeof mermaid !== 'undefined') return Promise.resolve();
  if (!mermaidPromise) {
    mermaidPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/vendor/mermaid.min.js';
      s.onload = () => { initMermaid(); resolve(); };
      s.onerror = () => { mermaidPromise = null; reject(new Error('mermaid load failed')); };
      document.head.appendChild(s);
    });
  }
  return mermaidPromise;
}
let mmdSeq = 0;
// Call on the LIVE node after markdown lands: async render replaces the
// code block in place. Invalid/incomplete diagrams keep the code fallback.
function renderMermaidIn(root) {
  if (!root) return;
  const codes = Array.from(root.querySelectorAll('pre > code.language-mermaid')).filter(c => !c._mmdRendered);
  if (!codes.length) return;
  codes.forEach(c => { c._mmdRendered = true; });
  ensureMermaid().then(() => {
    codes.forEach(code => {
      if (!code.isConnected) return;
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
  }).catch(() => { codes.forEach(c => { c._mmdRendered = false; }); });
}
// LaTeX math via KaTeX: $$…$$ and \[…\] display blocks, $…$ and \(…\) inline.
// Inline $ delimiters must not hug whitespace so currency like "$5 和 $10"
// stays literal. \[ \] \( \) must be caught here BEFORE marked's escape
// tokenizer, which would otherwise strip the backslashes (\[ → [).
if (typeof katex !== 'undefined') {
  marked.use({
    extensions: [
      {
        name: 'mathBlock', level: 'block',
        start(src) {
          const i = src.indexOf('$$'), j = src.indexOf('\\[');
          const arr = [i, j].filter(x => x >= 0);
          return arr.length ? Math.min(...arr) : -1;
        },
        tokenizer(src) {
          // block-level capture: lines starting with "+ " inside \[…\] would
          // otherwise be torn off as markdown lists before inline math runs.
          // Reject blank-line-spanning matches so an unclosed delimiter can't
          // swallow the rest of the message.
          let m = /^\$\$([\s\S]+?)\$\$/.exec(src);
          if (m && !m[1].includes('\n\n')) return { type: 'mathBlock', raw: m[0], text: m[1].trim() };
          m = /^\\\[([\s\S]+?)\\\]/.exec(src);
          if (m && !m[1].includes('\n\n')) return { type: 'mathBlock', raw: m[0], text: m[1].trim() };
        },
        renderer(token) {
          return katex.renderToString(token.text, { displayMode: true, throwOnError: false });
        },
      },
      {
        name: 'mathInline', level: 'inline',
        start(src) {
          const i = src.indexOf('$'), j = src.indexOf('\\['), k = src.indexOf('\\(');
          const arr = [i, j, k].filter(x => x >= 0);
          return arr.length ? Math.min(...arr) : -1;
        },
        tokenizer(src) {
          let m = /^\\\[([\s\S]+?)\\\]/.exec(src);
          if (m) return { type: 'mathInline', raw: m[0], text: m[1].trim(), display: true };
          m = /^\\\(([\s\S]+?)\\\)/.exec(src);
          if (m) return { type: 'mathInline', raw: m[0], text: m[1].trim(), display: false };
          m = /^\$(?!\s)((?:\\.|[^$\\\n])*?[^\s$])\$/.exec(src);
          if (m) return { type: 'mathInline', raw: m[0], text: m[1], display: false };
        },
        renderer(token) {
          return katex.renderToString(token.text, { displayMode: !!token.display, throwOnError: false });
        },
      },
    ],
  });
}
// CJK prose writes **标题：**正文 with no space after the closing delimiter.
// Strict CommonMark flanking rules reject that closer (preceded by punctuation
// ：, followed by a non-punctuation CJK char), leaving literal asterisks.
// Accept the closer when a CJK character follows; inner markup still parses.
(function () {
  const CJK = '\\u2e80-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef';
  const mk = (name, star, tag) => ({
    name, level: 'inline',
    start(src) { return src.indexOf(star); },
    tokenizer(src) {
      const re = new RegExp('^' + (star === '**' ? '\\*\\*' : '\\*') + '(?!\\s)([^\\n*]*?[^\\s*])' + (star === '**' ? '\\*\\*' : '\\*') + '(?=[' + CJK + '])');
      const m = re.exec(src);
      if (m) return { type: name, raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1]) };
    },
    renderer(token) { return '<' + tag + '>' + this.parser.parseInline(token.tokens) + '</' + tag + '>'; },
  });
  marked.use({ extensions: [mk('cjkEm', '*', 'em'), mk('cjkStrong', '**', 'strong')] });
})();

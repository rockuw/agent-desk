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

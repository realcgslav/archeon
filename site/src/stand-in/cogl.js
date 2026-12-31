// Cogl hands the shader to the graphics card; here it only carries the source to stand-in/clutter.js
const Snippet = {new: (_hook, decl) => ({decl, code: '', set_replace(code) {
    this.code = code;
}})};

export default {Snippet, SnippetHook: {FRAGMENT: 2048}, Color: class {}};

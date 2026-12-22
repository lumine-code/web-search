module.exports = {
  version: 1,
  dependencies: ["language-javascript"],
  viewport: { width: 1100, height: 740 },
  async prepare({ open, state, lumine }) {
    lumine.config.set("web-search.visibleEngines", ["Google", "MDN", "GitHub", "Stack Overflow"]);
    state.editor = await open("schedule.js");
    const row = 19;
    const name = "Intl.DateTimeFormat";
    const column = state.editor.lineTextForBufferRow(row).indexOf(name);
    if (column < 0) throw new Error("Missing date formatter");
    state.editor.setSelectedBufferRange([
      [row, column],
      [row, column + name.length],
    ]);
  },
  scenes: [
    {
      id: "search-with",
      file: "demo.png",
      caption: "Choose a search engine for the selected JavaScript API.",
      async run({ command, state }) {
        await command("web-search:search-with", state.editor.getElement());
      },
      ready() {
        return document
          .querySelector(".web-search .select-list")
          ?.textContent.includes("Stack Overflow");
      },
    },
  ],
};

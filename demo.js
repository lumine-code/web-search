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
        const text = document.querySelector(".web-search .select-list")?.textContent;
        return text?.includes("Add search engine") && text.includes("Stack Overflow");
      },
    },
    {
      id: "add-engine",
      file: "demo-add.png",
      caption: "Add Can I Use to look up browser compatibility.",
      async run({ lumine, waitFor }) {
        const active = () =>
          lumine.workspace
            .getModalPanels()
            .find((panel) => panel.isVisible())
            ?.getItem();
        const list = active();
        await list.selectFirst();
        await list.confirmSelection();
        await waitFor(() => active() && active() !== list, "engine name");
        const name = active();
        await name.setQuery("Can I Use");
        name.confirm();
        await waitFor(() => active() && active() !== name, "search URL");
        await active().setQuery("https://caniuse.com/?search={query}");
      },
      ready({ lumine }) {
        const panel = lumine.workspace.getModalPanels().find((item) => item.isVisible());
        return panel?.getItem().getQuery().includes("search={query}");
      },
    },
  ],
};

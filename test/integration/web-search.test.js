const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Web Search", () => {
  let editor, main, open, mini;
  const command = "web-search:search";
  const send = (name = command, target = editor.element, detail) =>
    lumine.commands.dispatch(target, name, detail);
  const host = () => [...main.hosts][0];
  const active = () => [...main.hosts].find((item) => item.isVisible()).getModel();
  const addEngine = async () => {
    const list = active();
    await list.setQuery("add search engine");
    assert.equal(list.getSelectedItem().name, "Add search engine…");
    await list.confirmSelection();
  };
  const address = () => new URL(open.mock.calls.at(-1).arguments[0]);

  beforeEach(async (testContext) => {
    globalThis.attachToDOM(lumine.workspace.getElement());
    open = testContext.mock.method(lumine.shell, "openExternal", async () => {});
    editor = await lumine.workspace.open();
    editor.setText("outer document");
    editor.selectAll();
    main = (await lumine.packages.activatePackage("web-search")).mainModule;
  });

  afterEach(async () => {
    mini?.destroy();
    mini = null;
    if (lumine.packages.isPackageLoaded("web-search"))
      await lumine.packages.unloadPackage("web-search");
    editor.destroy();
  });

  it("encodes a read-only selection as one Google query without changing the selection", async () => {
    const text = "C++ & C# / żółć? = 80% 🪻";
    editor.setText(text);
    editor.selectAll();
    editor.setReadOnly(true);
    await send();
    assert.equal(open.mock.callCount(), 1);
    assert.equal(address().origin, "https://www.google.com");
    assert.deepEqual([...address().searchParams], [["q", text]]);
    assert.equal(editor.getSelectedText(), text);
  });

  it("never searches the outer editor from an empty or masked nested mini editor", async () => {
    mini = lumine.workspace.buildTextEditor({ mini: true });
    editor.element.appendChild(mini.element);
    const target = mini.element.getInputElement();
    mini.setText("inner query");
    mini.setCursorBufferPosition([0, 0]);
    assert.equal(lumine.commands.canDispatch(target, command), false);
    await send(command, target);
    mini.selectAll();
    mini.element.style.webkitTextSecurity = "disc";
    await send(command, target);
    await send("web-search:search-for", target);
    assert.equal(main.hosts.size, 0);
    assert.equal(open.mock.callCount(), 0);
    mini.element.style.webkitTextSecurity = "none";
    await send(command, target);
    assert.equal(open.mock.callCount(), 1);
    assert.equal(address().searchParams.get("q"), "inner query");
  });

  it("rejects empty, blank, oversized and multiple selections without a fallback", async () => {
    for (const text of ["", "  \t\n ", "a".repeat(2049)]) {
      editor.setText(text);
      editor.selectAll();
      assert.equal(lumine.commands.canDispatch(editor.element, command), false);
      await send();
    }
    editor.setSelectedBufferRanges([
      [
        [0, 0],
        [0, 2],
      ],
      [
        [0, 4],
        [0, 6],
      ],
    ]);
    await send();
    assert.equal(lumine.commands.canDispatch(editor.element, "web-search:search-with"), false);
    assert.equal(open.mock.callCount(), 0);
  });

  it("uses the chosen engine and the selection captured before opening the picker", async () => {
    await send("web-search:search-with");
    const list = host().getModel();
    editor.setText("changed");
    await list.selectItemById("DuckDuckGo");
    list.confirmSelection();
    assert.equal(address().hostname, "duckduckgo.com");
    assert.equal(address().searchParams.get("q"), "outer document");
    assert.equal(lumine.config.get("web-search.defaultEngine"), "Google");
    assert.equal(main.hosts.size, 0);
  });

  it("selects a persistent default from the workspace without opening the browser", async () => {
    await send("web-search:select-default", lumine.workspace.getElement());
    const list = host().getModel();
    await list.selectItemById("MDN");
    list.confirmSelection();
    assert.equal(open.mock.callCount(), 0);
    assert.equal(lumine.config.get("web-search.defaultEngine"), "MDN");
    await send();
    assert.equal(address().hostname, "developer.mozilla.org");
  });

  it("previews the query, waits for confirmation and accepts an empty starting selection", async () => {
    await send("web-search:search-for");
    const dialog = host().getModel();
    assert.equal(dialog.getQuery(), "outer document");
    dialog.setQuery("   ");
    dialog.confirm();
    assert.equal(open.mock.callCount(), 0);
    dialog.setQuery("  edited query  ");
    dialog.confirm();
    assert.equal(address().searchParams.get("q"), "edited query");
    editor.setCursorBufferPosition([0, 1]);
    await send("web-search:search-for");
    assert.equal(host().getModel().getQuery(), "");
    host().cancel();
    assert.equal(open.mock.callCount(), 1);
  });

  it("refreshes the ordered submenu and preserves custom URL parameters", async () => {
    lumine.config.set("web-search.customEngines", [
      "Docs = https://example.org/find?q=site%3Adocs+{query}&lang=en",
    ]);
    lumine.config.set("web-search.visibleEngines", ["Docs", "Bing", "docs", "Unknown"]);
    const menu = lumine.contextMenu.templateForEvent({ target: editor.element });
    const rows = menu.find((row) => row.label === "Search With").submenu;
    assert.deepEqual(
      rows.map((row) => row.label),
      ["Docs", "Bing"],
    );
    assert.equal(
      menu.some((row) => row.label === "Search with Google"),
      true,
    );
    await send(rows[0].command, editor.element, rows[0].commandDetail);
    assert.equal(address().hostname, "example.org");
    assert.equal(address().searchParams.get("lang"), "en");
    assert.equal(address().searchParams.get("q"), "site:docs outer document");
  });

  it("rejects invalid destinations, ambiguous templates and built-in overrides", async () => {
    lumine.config.set("web-search.customEngines", [
      "Google = https://example.org/?q={query}",
      "Local = file:///search/{query}",
      "Host = https://{query}.example.org/",
      "Credentials = https://user@example.org/?q={query}",
      "Twice = https://example.org/?q={query}&again={query}",
      "Missing = https://example.org/",
    ]);
    for (const engine of ["Local", "Host", "Credentials", "Twice", "Missing", "Unknown"]) {
      await send(command, editor.element, { engine });
    }
    assert.equal(open.mock.callCount(), 0);
    await send();
    assert.equal(address().hostname, "www.google.com");
    lumine.config.set("web-search.defaultEngine", "Missing");
    await send();
    assert.equal(open.mock.callCount(), 1);
  });

  it("adds a visible engine and resumes the original search without sending it", async () => {
    lumine.config.set("web-search.visibleEngines", ["Bing"]);
    await send("web-search:search-with");
    const list = active();
    assert.equal(list.getSelectedItemId(), "Bing");
    await addEngine();
    const form = active();
    await form.setValues({
      name: "  Python Docs ",
      url: "https://docs.python.org/3/search.html?q={query}",
    });
    editor.setText("changed");
    await form.confirm();
    assert.equal(active(), list);
    assert.equal(list.getQuery(), "");
    assert.equal(list.getSelectedItemId(), "Python Docs");
    assert.deepEqual(lumine.config.get("web-search.visibleEngines"), ["Bing", "Python Docs"]);
    assert.deepEqual(lumine.config.get("web-search.customEngines"), [
      "Python Docs = https://docs.python.org/3/search.html?q={query}",
    ]);
    assert.equal(open.mock.callCount(), 0);
    list.confirmSelection();
    assert.equal(address().hostname, "docs.python.org");
    assert.equal(address().searchParams.get("q"), "outer document");
    assert.equal(lumine.config.get("web-search.defaultEngine"), "Google");
  });

  it("validates names and templates before offering a new default", async () => {
    await send("web-search:select-default", lumine.workspace.getElement());
    const list = active();
    await addEngine();
    const form = active();
    const name = form.getFieldEditor("name");
    const url = form.getFieldEditor("url");
    const errors = () => form.getElement().querySelectorAll('[role="alert"]');
    for (const invalid of [" ", "goOGLE", "Other,Engine", "A=B"]) {
      name.setText(invalid);
      form.focusField("url");
      form.confirm();
      await form.update();
      assert.equal(active(), form);
      assert.equal(errors().length, 2);
      assert.equal(name.getElement().hasFocus(), true);
    }
    name.setText("Docs");
    for (const invalid of [
      "http://example.org/{query}",
      "https://{query}.example.org/",
      "https://example.org/",
    ]) {
      url.setText(invalid);
      form.confirm();
      await form.update();
      assert.equal(url.getElement().hasFocus(), true);
      assert.equal(name.getText(), "Docs");
      assert.equal(errors().length, 1);
    }
    assert.deepEqual(lumine.config.get("web-search.customEngines"), []);
    url.setText("https://example.org/?tags=a,b&q={query}");
    await lumine.commands.dispatch(url.getElement(), "core:confirm");
    assert.equal(active(), list);
    assert.equal(list.getSelectedItemId(), "Docs");
    assert.equal(lumine.config.get("web-search.defaultEngine"), "Google");
    assert.deepEqual(lumine.config.get("web-search.visibleEngines"), []);
    list.confirmSelection();
    assert.equal(lumine.config.get("web-search.defaultEngine"), "Docs");
    assert.equal(open.mock.callCount(), 0);
    await send();
    assert.equal(address().searchParams.get("tags"), "a,b");
  });

  it("returns directly to the filtered picker on back and discards a cancelled addition", async () => {
    await send("web-search:search-with");
    const list = active();
    await addEngine();
    await active().setValues({ name: "Docs", url: "https://example.org/{query}" });
    assert.equal(lumine.workspace.popModal(), true);
    assert.equal(active(), list);
    assert.equal(list.getQuery(), "add search engine");
    await list.confirmSelection();
    assert.deepEqual(active().getValues(), { name: "", url: "" });
    [...main.hosts].find((item) => item.isVisible()).cancel();
    assert.equal(main.hosts.size, 0);
    assert.deepEqual(lumine.config.get("web-search.customEngines"), []);
    assert.equal(open.mock.callCount(), 0);
  });

  it("edits a custom engine and keeps its default and visibility without a search", async () => {
    const workspace = lumine.workspace.getElement();
    assert.equal(lumine.commands.canDispatch(workspace, "web-search:edit-engine"), false);
    lumine.config.set("web-search.customEngines", ["Old = https://example.org/?q={query}"]);
    lumine.config.set("web-search.visibleEngines", ["Old", "Bing"]);
    lumine.config.set("web-search.defaultEngine", "old");
    await send("web-search:edit-engine", workspace);
    await active().confirmSelection();
    const form = active();
    assert.equal(form.getValues().name, "Old");
    form.getFieldEditor("name").setText("Google");
    form.confirm();
    assert.equal(active(), form);
    await form.setValues({ name: "New", url: "https://example.org/find?q={query}" });
    form.confirm();
    assert.equal(lumine.config.get("web-search.defaultEngine"), "New");
    assert.deepEqual(lumine.config.get("web-search.visibleEngines"), ["New", "Bing"]);
    assert.deepEqual(lumine.config.get("web-search.customEngines"), [
      "New = https://example.org/find?q={query}",
    ]);
    assert.equal(open.mock.callCount(), 0);
  });

  it("reports a failed launch without including the query in the warning", async (testContext) => {
    const warn = testContext.mock.method(lumine.notifications, "addWarning", () => {});
    open.mock.mockImplementation(async () => {
      throw new Error("outer document");
    });
    await send();
    assert.deepEqual(
      warn.mock.calls.map((call) => call.arguments),
      [["Unable to open the web search in your browser."]],
    );
  });

  it("releases the picker and command registrations on unload", async () => {
    await send("web-search:search-with");
    const picker = host();
    await lumine.packages.unloadPackage("web-search");
    assert.equal(picker.isVisible(), false);
    assert.equal(lumine.commands.canDispatch(editor.element, command), false);
    assert.equal(open.mock.callCount(), 0);
  });
});

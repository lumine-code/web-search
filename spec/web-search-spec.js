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
    expect(list.getSelectedItem().name).toBe("Add search engine…");
    await list.confirmSelection();
  };
  const address = () => new URL(open.calls.mostRecent().args[0]);

  beforeEach(async () => {
    jasmine.useRealClock();
    jasmine.attachToDOM(lumine.workspace.getElement());
    open = jasmine.isSpy(lumine.shell.openExternal)
      ? lumine.shell.openExternal
      : spyOn(lumine.shell, "openExternal");
    open.calls.reset();
    open.and.resolveTo();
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
    expect(open).toHaveBeenCalledTimes(1);
    expect(address().origin).toBe("https://www.google.com");
    expect([...address().searchParams]).toEqual([["q", text]]);
    expect(editor.getSelectedText()).toBe(text);
  });

  it("never searches the outer editor from an empty or masked nested mini editor", async () => {
    mini = lumine.workspace.buildTextEditor({ mini: true });
    editor.element.appendChild(mini.element);
    const target = mini.element.getInputElement();
    mini.setText("inner query");
    mini.setCursorBufferPosition([0, 0]);
    expect(lumine.commands.canDispatch(target, command)).toBeFalse();
    await send(command, target);
    mini.selectAll();
    mini.element.style.webkitTextSecurity = "disc";
    await send(command, target);
    await send("web-search:search-for", target);
    expect(main.hosts.size).toBe(0);
    expect(open).not.toHaveBeenCalled();
    mini.element.style.webkitTextSecurity = "none";
    await send(command, target);
    expect(open).toHaveBeenCalledTimes(1);
    expect(address().searchParams.get("q")).toBe("inner query");
  });

  it("rejects empty, blank, oversized and multiple selections without a fallback", async () => {
    for (const text of ["", "  \t\n ", "a".repeat(2049)]) {
      editor.setText(text);
      editor.selectAll();
      expect(lumine.commands.canDispatch(editor.element, command)).toBeFalse();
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
    expect(lumine.commands.canDispatch(editor.element, "web-search:search-with")).toBeFalse();
    expect(open).not.toHaveBeenCalled();
  });

  it("uses the chosen engine and the selection captured before opening the picker", async () => {
    await send("web-search:search-with");
    const list = host().getModel();
    editor.setText("changed");
    await list.selectItemById("DuckDuckGo");
    list.confirmSelection();
    expect(address().hostname).toBe("duckduckgo.com");
    expect(address().searchParams.get("q")).toBe("outer document");
    expect(lumine.config.get("web-search.defaultEngine")).toBe("Google");
    expect(main.hosts.size).toBe(0);
  });

  it("selects a persistent default from the workspace without opening the browser", async () => {
    await send("web-search:select-default", lumine.workspace.getElement());
    const list = host().getModel();
    await list.selectItemById("MDN");
    list.confirmSelection();
    expect(open).not.toHaveBeenCalled();
    expect(lumine.config.get("web-search.defaultEngine")).toBe("MDN");
    await send();
    expect(address().hostname).toBe("developer.mozilla.org");
  });

  it("previews the query, waits for confirmation and accepts an empty starting selection", async () => {
    await send("web-search:search-for");
    const dialog = host().getModel();
    expect(dialog.getQuery()).toBe("outer document");
    dialog.setQuery("   ");
    dialog.confirm();
    expect(open).not.toHaveBeenCalled();
    dialog.setQuery("  edited query  ");
    dialog.confirm();
    expect(address().searchParams.get("q")).toBe("edited query");
    editor.setCursorBufferPosition([0, 1]);
    await send("web-search:search-for");
    expect(host().getModel().getQuery()).toBe("");
    host().cancel();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("refreshes the ordered submenu and preserves custom URL parameters", async () => {
    lumine.config.set("web-search.customEngines", [
      "Docs = https://example.org/find?q=site%3Adocs+{query}&lang=en",
    ]);
    lumine.config.set("web-search.visibleEngines", ["Docs", "Bing", "docs", "Unknown"]);
    const menu = lumine.contextMenu.templateForEvent({ target: editor.element });
    const rows = menu.find((row) => row.label === "Search With").submenu;
    expect(rows.map((row) => row.label)).toEqual(["Docs", "Bing"]);
    expect(menu.some((row) => row.label === "Search with Google")).toBeTrue();
    await send(rows[0].command, editor.element, rows[0].commandDetail);
    expect(address().hostname).toBe("example.org");
    expect(address().searchParams.get("lang")).toBe("en");
    expect(address().searchParams.get("q")).toBe("site:docs outer document");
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
    expect(open).not.toHaveBeenCalled();
    await send();
    expect(address().hostname).toBe("www.google.com");
    lumine.config.set("web-search.defaultEngine", "Missing");
    await send();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("adds a visible engine and resumes the original search without sending it", async () => {
    lumine.config.set("web-search.visibleEngines", ["Bing"]);
    await send("web-search:search-with");
    const list = active();
    expect(list.getSelectedItemId()).toBe("Bing");
    await addEngine();
    const form = active();
    await form.setValues({
      name: "  Python Docs ",
      url: "https://docs.python.org/3/search.html?q={query}",
    });
    editor.setText("changed");
    await form.confirm();
    expect(active()).toBe(list);
    expect(list.getQuery()).toBe("");
    expect(list.getSelectedItemId()).toBe("Python Docs");
    expect(lumine.config.get("web-search.visibleEngines")).toEqual(["Bing", "Python Docs"]);
    expect(lumine.config.get("web-search.customEngines")).toEqual([
      "Python Docs = https://docs.python.org/3/search.html?q={query}",
    ]);
    expect(open).not.toHaveBeenCalled();
    list.confirmSelection();
    expect(address().hostname).toBe("docs.python.org");
    expect(address().searchParams.get("q")).toBe("outer document");
    expect(lumine.config.get("web-search.defaultEngine")).toBe("Google");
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
      expect(active()).toBe(form);
      expect(errors().length).toBe(2);
      expect(name.getElement().hasFocus()).toBeTrue();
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
      expect(url.getElement().hasFocus()).toBeTrue();
      expect(name.getText()).toBe("Docs");
      expect(errors().length).toBe(1);
    }
    expect(lumine.config.get("web-search.customEngines")).toEqual([]);
    url.setText("https://example.org/?tags=a,b&q={query}");
    await lumine.commands.dispatch(url.getElement(), "core:confirm");
    expect(active()).toBe(list);
    expect(list.getSelectedItemId()).toBe("Docs");
    expect(lumine.config.get("web-search.defaultEngine")).toBe("Google");
    expect(lumine.config.get("web-search.visibleEngines")).toEqual([]);
    list.confirmSelection();
    expect(lumine.config.get("web-search.defaultEngine")).toBe("Docs");
    expect(open).not.toHaveBeenCalled();
    await send();
    expect(address().searchParams.get("tags")).toBe("a,b");
  });

  it("returns directly to the filtered picker on back and discards a cancelled addition", async () => {
    await send("web-search:search-with");
    const list = active();
    await addEngine();
    await active().setValues({ name: "Docs", url: "https://example.org/{query}" });
    expect(lumine.workspace.popModal()).toBeTrue();
    expect(active()).toBe(list);
    expect(list.getQuery()).toBe("add search engine");
    await list.confirmSelection();
    expect(active().getValues()).toEqual({ name: "", url: "" });
    [...main.hosts].find((item) => item.isVisible()).cancel();
    expect(main.hosts.size).toBe(0);
    expect(lumine.config.get("web-search.customEngines")).toEqual([]);
    expect(open).not.toHaveBeenCalled();
  });

  it("edits a custom engine and keeps its default and visibility without a search", async () => {
    const workspace = lumine.workspace.getElement();
    expect(lumine.commands.canDispatch(workspace, "web-search:edit-engine")).toBeFalse();
    lumine.config.set("web-search.customEngines", ["Old = https://example.org/?q={query}"]);
    lumine.config.set("web-search.visibleEngines", ["Old", "Bing"]);
    lumine.config.set("web-search.defaultEngine", "old");
    await send("web-search:edit-engine", workspace);
    await active().confirmSelection();
    const form = active();
    expect(form.getValues().name).toBe("Old");
    form.getFieldEditor("name").setText("Google");
    form.confirm();
    expect(active()).toBe(form);
    await form.setValues({ name: "New", url: "https://example.org/find?q={query}" });
    form.confirm();
    expect(lumine.config.get("web-search.defaultEngine")).toBe("New");
    expect(lumine.config.get("web-search.visibleEngines")).toEqual(["New", "Bing"]);
    expect(lumine.config.get("web-search.customEngines")).toEqual([
      "New = https://example.org/find?q={query}",
    ]);
    expect(open).not.toHaveBeenCalled();
  });

  it("reports a failed launch without including the query in the warning", async () => {
    const warn = spyOn(lumine.notifications, "addWarning");
    open.and.rejectWith(new Error("outer document"));
    await send();
    expect(warn).toHaveBeenCalledOnceWith("Unable to open the web search in your browser.");
  });

  it("releases the picker and command registrations on unload", async () => {
    await send("web-search:search-with");
    const picker = host();
    await lumine.packages.unloadPackage("web-search");
    expect(picker.isVisible()).toBeFalse();
    expect(lumine.commands.canDispatch(editor.element, command)).toBeFalse();
    expect(open).not.toHaveBeenCalled();
  });
});

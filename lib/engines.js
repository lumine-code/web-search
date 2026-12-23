const builtins = [
  ["Google", "https://www.google.com/search?q={query}"],
  ["DuckDuckGo", "https://duckduckgo.com/?q={query}"],
  ["Bing", "https://www.bing.com/search?q={query}"],
  ["GitHub", "https://github.com/search?type=code&q={query}"],
  ["Stack Overflow", "https://stackoverflow.com/search?q={query}"],
  ["MDN", "https://developer.mozilla.org/en-US/search?q={query}"],
  ["npm", "https://www.npmjs.com/search?q={query}"],
  ["PyPI", "https://pypi.org/search/?q={query}"],
  ["Wikipedia", "https://en.wikipedia.org/wiki/Special:Search?search={query}"],
];

function key(name) {
  return typeof name === "string" ? name.trim().toLowerCase() : "";
}

function customEngine(entry) {
  if (typeof entry !== "string") return;
  const separator = entry.indexOf("=");
  if (separator <= 0) return;
  const name = entry.slice(0, separator).trim();
  const template = entry.slice(separator + 1).trim();
  if (!name || name.includes("&") || !validTemplate(template)) return;
  return { name, template };
}

function validTemplate(template) {
  if (/[\s\\]/.test(template)) return false;
  // Require a fixed HTTPS destination. A selection must never choose the host.
  if (!/^https:\/\/[^/?#{}]+[/?#]/i.test(template) || template.split("{query}").length !== 2)
    return false;
  const url = URL.parse(template);
  return Boolean(url && !url.username && !url.password);
}

function readEngines({ customEngines = [], visibleEngines = [], defaultEngine } = {}) {
  const engines = new Map(builtins.map(([name, template]) => [key(name), { name, template }]));
  for (const entry of customEngines) {
    const engine = customEngine(entry);
    if (engine && !engines.has(key(engine.name))) engines.set(key(engine.name), engine);
  }
  const find = (name) => engines.get(key(name));
  const all = [...engines.values()];
  const visible = visibleEngines.length
    ? [...new Set(visibleEngines.map(find).filter(Boolean))]
    : all;
  return { all, visible, find, preferred: find(defaultEngine) };
}

function nameError(name, engines) {
  if (!name) return "Enter a search engine name.";
  if (/[,=&\\\r\n]/.test(name))
    return "Choose a name without commas, ampersands, backslashes or equals signs.";
  if (engines.find(name)) return "A search engine already uses this name.";
}

function saveEngine(name, template) {
  const settings = lumine.config.get("web-search");
  const errors = {};
  const error = nameError(name, readEngines(settings));
  if (error) errors.name = error;
  const entry = `${name} = ${template.replaceAll(",", "%2C")}`;
  if (!validTemplate(template))
    errors.url = "Enter an HTTPS URL with one {query} after the host and no credentials.";
  if (errors.name || errors.url) return errors;
  const { customEngines, visibleEngines } = settings;
  lumine.config.transact(() => {
    lumine.config.set("web-search.customEngines", [...customEngines, entry]);
    if (visibleEngines.length && !visibleEngines.some((other) => key(other) === key(name))) {
      lumine.config.set("web-search.visibleEngines", [...visibleEngines, name]);
    }
  });
}

function searchUrl(engine, query) {
  return engine.template.replace("{query}", encodeURIComponent(query.toWellFormed()));
}

module.exports = { readEngines, searchUrl, saveEngine };

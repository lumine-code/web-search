# web-search

Look up selected text with your preferred search engine.

## Features

- **Direct search**: send one selection to your default engine from a document, read-only view or mini editor.
- **Search With**: choose a different engine for one search from the context menu or a filterable list.
- **Search For**: review and edit the selected text before searching, or start with an empty query.
- **Custom engines**: add documentation sites, issue trackers and other search pages directly from either picker.

![Choose a search engine for the selected JavaScript API.](.github/demo.png)

![Add Can I Use to look up browser compatibility.](.github/demo-add.png)

## Installation

To install `web-search` search for it in the Install pane of the Lumine settings, or run the command `lumine --install lumine-code/web-search`.

## Commands

Commands available in `lumine-text-editor`:

- `web-search:search`: search for the selected text with the default engine,
- `web-search:search-with`: select an engine for this search,
- `web-search:search-for`: edit or enter a query and confirm to search with the default engine.

Commands available in `lumine-workspace`:

- `web-search:edit-engine`: edit a custom engine and keep its place in the list,
- `web-search:select-default`: choose the default engine for future searches.

## Usage

Select text and choose **Search with Google** from the context menu. To change the default, open **Packages > Web Search > Select Default…**. The built-in choices are Google, DuckDuckGo, Bing, GitHub code search, Stack Overflow, MDN, npm, PyPI and Wikipedia.

A search opens the query in your default browser. The destination receives the text and the browser may keep it in its history. Use **Search For…** to remove private details before confirming. The package keeps no query history.

Direct search requires one nonblank selection of at most 2,048 UTF-16 code units. For an empty, oversized or multiple selection, **Search For…** starts with a blank field. Masked password fields are excluded.

## Configuration

Open **Search > Search With…** or **Packages > Web Search > Select Default…** and choose **+ Add search engine…**. Enter a unique name such as `Python Docs` and an HTTPS URL such as `https://docs.python.org/3/search.html?q={query}` in the same form. Confirm from either field to save. The picker returns with the new engine highlighted. Confirm again to search or make it the default.

If you restricted **Visible search engines**, the new engine joins the end of that list. Choose **Edit Search Engine…** to rename a custom engine or change its URL. Remove entries in **Custom search engines**. For example, the Python documentation entry looks like this.

```text
Python Docs = https://docs.python.org/3/search.html?q={query}
```

Use a unique name and an HTTPS URL with one `{query}` after the host. A literal comma in a URL must be written as `%2C`. The first definition of a name wins, including built-in names. Invalid templates are ignored. If a custom default is removed, select a new default to resume direct searches.

To keep the picker short, set **Visible search engines** to `Python Docs, MDN, GitHub`. **Select Default…** always lists every engine.

## Contributing

Got ideas to make this package better, found a bug, or want to help add new features? Just drop your thoughts on GitHub. Any feedback is welcome!

# `layouts`

Hugo templates. `LAYOUT.md` in the root explains the design behind them.

- `_default/`: Templates for each kind of page.
- `partials/`: Pieces the page templates share.
- `shortcodes/`: Shortcodes, for use in the Markdown of reviews and comparisons.
- `404.html`: The page for a missing address. It suggests reviews instead.
- `index.html`: The home page.

Hugo reads every file under `layouts/`, this one too, so keep double curly
braces out of it.

## See it live

- [executive product reviews](https://csuitenecessities.com/): the site this builds
- [single product reviews](https://csuitenecessities.com/reviews/): all the single reviews

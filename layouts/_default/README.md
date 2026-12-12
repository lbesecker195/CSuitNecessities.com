# `layouts/_default`

Templates for each kind of page.

- `_markup/`: Render hooks. `render-image.html` makes each image in a page a
  product link, and `render-link.html` tags and marks outbound links. It has no
  README because Hugo would try to load one as a hook.
- `baseof.html`: The HTML document every page is placed in.
- `landing.html`: A landing page, with no site header.
- `list.html`: A section, such as all reviews.
- `single.html`: One review or comparison.
- `taxonomy.html`: One category.
- `terms.html`: The list of categories.

Hugo reads every file under `layouts/`, this one too, so keep double curly
braces out of it.

## See it live

- [hands-on desk and travel reviews](https://csuitenecessities.com/reviews/): all the single reviews
- [executive gear head-to-heads](https://csuitenecessities.com/compare/): all the comparisons
- [product categories](https://csuitenecessities.com/categories/): every category

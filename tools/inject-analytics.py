#!/usr/bin/env python3
"""Ensure every static passthrough page carries this site's analytics tags.

Hugo-rendered pages get their tags from layouts/partials/head.html, so they
need nothing here. Files under static/ are copied to the site root verbatim --
Hugo never opens them -- so they are the one place the shared <head> cannot
reach. This script closes that gap and is meant to run automatically from the
pre-commit hook in .githooks/.

Two tags are kept in sync, and the same two rules apply to both:

  * A page that ALREADY carries a tag of that kind is never touched. Those
    pages are mirrors of our other properties and they report to their own
    accounts on purpose -- Ikemen-Club reports to SSA acct_sxpmnrkfjk and to
    GTM-WMPFNQV3, not to this site's -- and silently rewriting the id would
    send another property's traffic to the wrong dashboard. The cost is that
    those mirrors do not appear in this site's reports; that is the trade the
    rule makes, and it is deliberate.
  * Ids are read from hugo.toml, never hardcoded, so each one lives in exactly
    one place for the whole site.

Unlike head.html there is no `hugo server` guard available here: these files
are served as-is. They are only reached over the real domain, so in practice
localhost never loads them.

Idempotent: running it twice changes nothing. Exit 0 = tree is correct.
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
HEAD_RE = re.compile(r'</head>', re.I)


def conf(key):
    """Read one [params.analytics] string out of hugo.toml."""
    m = re.search(r'^\s*%s\s*=\s*"([^"]*)"' % re.escape(key),
                  (ROOT / "hugo.toml").read_text(encoding="utf-8"), re.M)
    return m.group(1).strip() if m else ""


def ssa_snippet(sid):
    return (
        '<!-- SeriouslySimpleAnalytics. Injected by tools/inject-analytics.py because\n'
        '     static/ bypasses layouts/partials/head.html. Do not hand-edit: re-run\n'
        '     the script instead. A page that already has its own wa.js tag is left\n'
        '     alone, so per-property account IDs survive. -->\n'
        f'<script src="https://seriouslysimpleanalytics.com/wa.js" data-site="{sid}" defer></script>\n'
    )


def gtm_snippet(cid):
    # Mirrors the block in layouts/partials/head.html -- keep the two in step.
    # The gtm.js push is what fires the container's Page View / "All Pages"
    # triggers; drop it and GA4 silently records nothing on these pages.
    return (
        '<!-- Google Tag Manager. Injected by tools/inject-analytics.py because\n'
        '     static/ bypasses layouts/partials/head.html. Do not hand-edit: re-run\n'
        '     the script instead. A page that already has a Google tag of its own is\n'
        '     left alone, so per-property container IDs survive. -->\n'
        f'<script async src="https://www.googletagmanager.com/gtm.js?id={cid}"></script>\n'
        '<script>\n'
        '  window.dataLayer = window.dataLayer || [];\n'
        '  function gtag(){dataLayer.push(arguments);}\n'
        "  gtag('js', new Date());\n"
        "  dataLayer.push({'gtm.start': new Date().getTime(), event: 'gtm.js'});\n"
        '</script>\n'
    )


# name, hugo.toml key, "this page already has one of these" test, snippet builder
TAGS = [
    ("SSA", "ssaSiteId",
     re.compile(r'<script[^>]+src="https://seriouslysimpleanalytics\.com/wa\.js"', re.I),
     ssa_snippet),
    # Any googletagmanager.com reference counts as "already tagged": gtm.js,
    # gtag/js and the ns.html noscript iframe all live on that host, so a mirror
    # using either install style is recognised and left alone.
    ("GTM", "gtmContainerId",
     re.compile(r'googletagmanager\.com', re.I),
     gtm_snippet),
]


def run(targets, check_only=False):
    rc = 0
    for name, key, present_re, build in TAGS:
        value = conf(key)
        if not value:
            print(f"  [{name}] {key} is empty in hugo.toml -- tag intentionally off, nothing to do")
            continue
        snippet = build(value)
        changed, skipped, problems = [], [], []
        for page in sorted(targets):
            html = page.read_text(encoding="utf-8")
            rel = page.relative_to(ROOT)
            if present_re.search(html):
                skipped.append(rel); continue
            if not HEAD_RE.search(html):
                problems.append(rel); continue
            changed.append(rel)
            if not check_only:
                page.write_text(HEAD_RE.sub(snippet + "</head>", html, count=1),
                                encoding="utf-8")

        for p in skipped:  print(f"  [{name}] already tagged, left alone : {p}")
        for p in changed:  print(f"  [{name}] {'WOULD TAG' if check_only else 'tagged'}                     : {p}")
        for p in problems: print(f"  [{name}] !! no </head>, SKIPPED      : {p}")
        print(f"  [{name}] -- {len(changed)} tagged, {len(skipped)} already had one, "
              f"{len(problems)} unusable (id {value})")
        if problems or (check_only and changed):
            rc = 1
    return rc


if __name__ == "__main__":
    check = "--check" in sys.argv
    dirs = [a for a in sys.argv[1:] if not a.startswith("-")] or ["static"]
    # Outside static/, only touch pages that ARE a static passthrough page --
    # i.e. whose directory also exists under static/. Everything else in
    # public/ is Hugo output that already gets the tags from head.html and is
    # rewritten on the next build; hand-editing it only creates drift.
    passthrough = {d.name for d in (ROOT / "static").iterdir() if d.is_dir()}
    pages = []
    for d in dirs:
        for page in (ROOT / d).glob("*/index.html"):
            if d.strip("/") == "static" or page.parent.name in passthrough:
                pages.append(page)
    sys.exit(run(pages, check))

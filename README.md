# camille.sh

The one-page home of camille.sh, a one-person studio that ships Mac and iPhone apps and, when the mood strikes, web things too. The name is a shell script. It is also, obviously, a shell, so every project is kept as one: an engraving in a cabinet, coming apart into characters and pixels, and printed badly on purpose. Hold the pointer over it and the print comes good.

## Run it

```sh
hugo server        # http://localhost:1313, rebuilds on save
hugo --minify      # writes the site to public/
```

That's it. Hugo minifies the CSS and bundles the JS on its own (esbuild lives inside it), so there is no `npm install`, no lockfile, and nothing to forget to update.

## What lives where

| path | what it is |
|---|---|
| `content/_index.md` | the words: about, freelance |
| `hugo.toml` | the facts: owner, email, KvK, VAT, GitHub, and the project list |
| `layouts/home.html` | the page |
| `layouts/baseof.html` | the document around it |
| `assets/css/site.css` | the page as it should have come off the press, and all the colours |
| `layouts/_partials/` | the engraving, and who this is for search engines |
| `assets/js/site.js` | runs the press: 12 prints a second, 24 under a pointer, only for what is on screen |
| `assets/js/press.js` | flattens each plate into layers (panels and headlines, shell, tones, small print) and feeds them to WebGL |
| `assets/js/type.js` | sets the words on a canvas, exactly where the browser put them |
| `assets/js/shader.js` | the bad printing: fuzz, colours out of register, grain, scanner tears |
| `assets/shells/` | the engravings, transparent AVIF of 1500 pixels at most |
| `static/fonts/` | Sorts Mill Goudy and Courier Prime, cut down to Latin and self-hosted, so no visitor ever phones Google. The Goudy comes in one weight; this cut is heavier, by a line of 18 units drawn around each letter (34 for the italic) |
| `static/card.jpg` | the picture in link previews: a screenshot of the hero at 1200×630 |
| `static/favicon.*`, `static/touch-icon.png` | the triton from the hero, turned 45°: bare in the tab, on apricot for the home screen |

The words on the page are real text. Once a plate is printed they turn transparent over the canvas, so they can still be selected, clicked, searched and read aloud. Without JavaScript the page is the same thing, printed clean. Without WebGL it loses the shells too.

## Deploying

The site lives at `/www/camille.sh` on the server as a checkout of this repo, next to its siblings, and Caddy serves `public/` from there.

```sh
ssh www@camille.sh
cd camille.sh && ./deploy.sh --pull
```

`deploy.sh` points at `deploy/freebsd/deploy.sh`: pull, build into `build/`, swap it in as `public/` in one move, then tell IndexNow which pages changed (`-n` skips that). `deploy/alpine/deploy.sh` is the same script for a Linux box.

## Adding a project

Find it a shell, a real species that has something to do with it, and put the engraving in `assets/shells/`. Then append a `[[params.projects]]` block in `hugo.toml`:

- `name`, `url`, `link` (the text of the link), `platform`, an optional `tagline`, and a `summary`. `heading` is the name with a `\u00ad` in it, if it may break over two lines.
- `shell` (the file name without `.avif`), `latin` and `note`: the engraving and its caption.
- `plate`: the layout, `a` to `e`, described in `site.css`.
- `fit`: where the shell sits, as centre x, centre y, width and height, in fractions of the plate.

Set `censored = 11` instead of a name and the plate comes out redacted, bars and all, for the project that isn't public yet. The number is the width of the bar in characters. The summary can carry bars of its own as `<span class="censor" style="--w:9ch"></span>`.

## The colours and the print

The palette is from *Her*: its warm apricot, peach and oxblood, with the green desk chair. It is set at the top of `assets/css/site.css` and nowhere else, apart from the `theme-color` in `baseof.html` and the ground of `static/touch-icon.png`; the scripts read it from there. Text is only ever ink or paper.

How bad the print is sits in one line, `PRINT` in `assets/js/press.js`. Small type gets less of everything, or it stops being type.

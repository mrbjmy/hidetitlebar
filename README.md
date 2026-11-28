# hidetitlebar

A [GNOME Shell](https://www.gnome.org/) extension that removes the
window-manager titlebar from X11/Xwayland windows — on startup, for every new
window, and manually from the window menu.

- **UUID:** `hidetitlebar@mrbjmy`
- **Targets:** GNOME Shell 45–51 (tested on 51.1)
- **License:** MIT (upstream attribution preserved in [LICENSE](LICENSE))

## What it does

| Situation | Result |
| --- | --- |
| Extension starts | Existing X11/Xwayland windows lose their WM frame. |
| New window appears | Its WM frame is removed shortly after creation. |
| Window menu (`Alt+Space`) | **Hide titlebar** / **Show titlebar** toggles one window. |
| `skip-apps` entry | That exact `WM_CLASS` keeps its frame. |
| Native Wayland window | Untouched — Mutter offers no decoration toggle. |

The window frame is removed with `_MOTIF_WM_HINTS` via `xprop`. This only
affects windows that go through Xwayland. Titlebars drawn *inside* an
application (Electron, GTK/Qt CSD, Flutter) are out of scope for a Shell
extension.

## Install

```sh
git clone https://github.com/mrbjmy/hidetitlebar.git
cd hidetitlebar
make install
gnome-extensions enable hidetitlebar@mrbjmy
```

For development, link the checkout instead of copying it:

```sh
make dev
make enable
```

A newly installed extension is discovered by GNOME Shell at compositor start:
restart the shell (X11: `Alt+F2`, `r`, Enter; Wayland: log out and back in).

## Settings

```sh
# Stop automatic mode; the manual window-menu toggle still works.
gsettings set org.gnome.shell.extensions.hidetitlebar auto-undecorate false

# Leave these WM_CLASS values decorated (exact match).
gsettings set org.gnome.shell.extensions.hidetitlebar skip-apps "['firefox', 'Blender']"

# Inspect the current values.
gsettings get org.gnome.shell.extensions.hidetitlebar auto-undecorate
gsettings get org.gnome.shell.extensions.hidetitlebar skip-apps
```

Find a window's class with `xprop -id <xid> WM_CLASS`.

## Project layout

```
.
├── hidetitlebar@mrbjmy/                 # extension, directory name == UUID
│   ├── extension.js                     # runtime logic
│   ├── metadata.json                    # identity, shell versions, schema
│   └── schemas/                         # GSettings schema + compiled copy
├── scripts/
│   ├── check.py                         # static validation
│   └── pack.py                          # deterministic zip builder
├── .github/workflows/ci.yml             # check + build on push/PR
├── Makefile                             # schemas / pack / install / dev
├── LICENSE                              # upstream MIT license
└── README.md
```

## Development

```sh
make check    # metadata, schema, syntax and package validation
make pack     # compile schemas and build the shell-extension zip
make install  # pack and install with gnome-extensions
```

`pack.py` builds the zip explicitly so `schemas/gschemas.compiled` is really
inside the archive; `gnome-extensions pack` omits it.

## Upstream

Based on [sunwxg/gnome-shell-extension-undecorate](https://github.com/sunwxg/gnome-shell-extension-undecorate).
The manual window-menu toggle is kept; automatic startup and new-window
handling, settings and packaging are added here.

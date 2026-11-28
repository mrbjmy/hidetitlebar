/*
 * hidetitlebar — remove window-manager titlebars on X11/Xwayland.
 *
 * Upstream idea: sunwxg/gnome-shell-extension-undecorate (MIT).
 * This fork adds automatic handling for existing and newly created windows.
 *
 * Limitations are deliberate: Mutter exposes no decoration toggle for native
 * Wayland windows, and titlebars drawn inside an application (GTK/Qt/CEF CSD)
 * cannot be changed from a Shell extension.
 */

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as WindowMenu from 'resource:///org/gnome/shell/ui/windowMenu.js';

const LOG_PREFIX = '[hidetitlebar]';

// _MOTIF_WM_HINTS = flags, functions, decorations, title, border
const HINTS_UNDECORATED = '0x2, 0x0, 0x0, 0x0, 0x0';
const HINTS_DECORATED = '0x2, 0x0, 0x1, 0x0, 0x0';

// Meta.Window.get_description() is the X11 window id in hex on Xwayland.
const XID_PATTERN = /^0x([0-9a-f]+)/i;

const WINDOW_TYPES = new Set([
    Meta.WindowType.NORMAL,
    Meta.WindowType.DIALOG,
    Meta.WindowType.MODAL_DIALOG,
    Meta.WindowType.UTILITY,
]);

const STARTUP_DELAY_MS = 400;
const NEW_WINDOW_DELAY_MS = 250;

/**
 * Return the X11 window id, or null for native Wayland windows.
 *
 * @param {Meta.Window} window - window to inspect
 * @returns {number | null} XID when the window has one
 */
function xidOf(window) {
    const description = window.get_description?.() ?? '';
    const match = XID_PATTERN.exec(description.trim());
    if (!match)
        return null;

    const xid = Number.parseInt(match[1], 16);
    return Number.isSafeInteger(xid) && xid > 0 ? xid : null;
}

/**
 * Set _MOTIF_WM_HINTS. No shell interpolation: argv goes straight to xprop.
 *
 * @param {Meta.Window} window - target window
 * @param {boolean} decorated - true to restore the WM frame
 * @returns {boolean} whether xprop was started
 */
function setMotifHints(window, decorated) {
    const xid = xidOf(window);
    if (xid === null)
        return false;

    const hint = decorated ? HINTS_DECORATED : HINTS_UNDECORATED;
    const argv = [
        'xprop', '-id', xid.toString(),
        '-f', '_MOTIF_WM_HINTS', '32c', '-set', '_MOTIF_WM_HINTS', hint,
    ];

    try {
        const [ok, pid] = GLib.spawn_async(
            null, argv, null, GLib.SpawnFlags.SEARCH_PATH, null, null);
        if (!ok)
            return false;

        GLib.child_watch_add(GLib.PRIORITY_DEFAULT, pid, (_pid, status) => {
            if (status !== 0)
                console.warn(`${LOG_PREFIX} xprop exited with status ${status}`);
        });
        return true;
    } catch (error) {
        console.error(`${LOG_PREFIX} could not run xprop: ${error}`);
        return false;
    }
}

function focusWindow(window) {
    if (window.focus)
        window.focus(global.get_current_time());
    else
        window.activate(global.get_current_time());
}

export default class HideTitlebarExtension extends Extension {
    enable() {
        if (this._enabled)
            return;
        this._enabled = true;

        this._settings = this.getSettings();
        this._pending = new Map(); // Meta.Window -> GLib source id
        this._autoActive = false;

        this._installWindowMenuToggle();

        this._settingsChangedId = this._settings.connect(
            'changed::auto-undecorate', () => {
                if (this._settings.get_boolean('auto-undecorate'))
                    this._startAuto();
                else
                    this._stopAuto();
            });

        if (this._settings.get_boolean('auto-undecorate'))
            this._startAuto();
    }

    disable() {
        if (!this._enabled)
            return;
        this._enabled = false;

        this._removeWindowMenuToggle();

        if (this._settingsChangedId) {
            this._settings.disconnect(this._settingsChangedId);
            this._settingsChangedId = 0;
        }

        this._stopAuto();
        this._settings = null;
    }

    _installWindowMenuToggle() {
        this._originalBuildMenu = WindowMenu.WindowMenu.prototype._buildMenu;
        const extension = this;

        this._buildMenuOverride = function (window) {
            extension._originalBuildMenu.call(this, window);
            this.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

            const decorated = window.decorated;
            const item = this.addAction(
                decorated ? _('Hide titlebar') : _('Show titlebar'), () => {
                    setMotifHints(window, !decorated);
                    focusWindow(window);
                });

            if (window.get_window_type() === Meta.WindowType.DESKTOP ||
                xidOf(window) === null)
                item.setSensitive(false);
        };

        WindowMenu.WindowMenu.prototype._buildMenu = this._buildMenuOverride;
    }

    _removeWindowMenuToggle() {
        if (!this._originalBuildMenu)
            return;

        WindowMenu.WindowMenu.prototype._buildMenu = this._originalBuildMenu;
        this._originalBuildMenu = null;
        this._buildMenuOverride = null;
    }

    _startAuto() {
        if (this._autoActive)
            return;
        this._autoActive = true;

        this._windowCreatedId = global.display.connect(
            'window-created', (_display, window) => this._queueApply(window));

        this._startupId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, STARTUP_DELAY_MS, () => {
                this._startupId = 0;
                this._applyToExistingWindows();
                return GLib.SOURCE_REMOVE;
            });
    }

    _stopAuto() {
        if (this._windowCreatedId) {
            global.display.disconnect(this._windowCreatedId);
            this._windowCreatedId = 0;
        }
        if (this._startupId) {
            GLib.source_remove(this._startupId);
            this._startupId = 0;
        }
        for (const id of this._pending.values())
            GLib.source_remove(id);
        this._pending.clear();
        this._autoActive = false;
    }

    _queueApply(window) {
        if (!window || this._pending.has(window))
            return;

        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, NEW_WINDOW_DELAY_MS, () => {
            this._pending.delete(window);
            this._applyToWindow(window);
            return GLib.SOURCE_REMOVE;
        });
        this._pending.set(window, id);
    }

    _applyToExistingWindows() {
        for (const actor of global.get_window_actors())
            this._applyToWindow(actor.meta_window);
    }

    _applyToWindow(window) {
        if (!window || window.is_destroyed?.())
            return;
        if (!WINDOW_TYPES.has(window.get_window_type()))
            return;
        if (!window.decorated)
            return;

        const wmClass = window.get_wm_class?.() ?? '';
        if (wmClass && this._settings.get_strv('skip-apps').includes(wmClass))
            return;

        setMotifHints(window, false);
    }
}

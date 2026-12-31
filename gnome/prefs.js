import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Soup from 'gi://Soup?version=3.0';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {ANSWERS, LOCALES, words} from './locale/index.js';
import {call, GUIDE, piRoam, piUrl} from './pi.js';

export default class ArcheonPrefs extends ExtensionPreferences {
    fillPreferencesWindow(win) {
        const s = this.getSettings(), w = words(s.get_string('lang')).prefs, http = new Soup.Session({timeout: 40}), stop = new Gio.Cancellable();
        win.set_default_size(800, 720);
        // The settings outlive the window, and one that is closed must not go on answering for the next: it would take the page
        // asked for before the new window reads it
        const heard = [], on = (signal, f) => heard.push(s.connect(signal, f));
        win.connect('close-request', () => {
            stop.cancel();
            heard.splice(0).forEach(id => s.disconnect(id));
            return false;
        });
        const page = (title, icon, name) => {
            const p = new Adw.PreferencesPage({title, icon_name: icon, name});
            win.add(p);
            return p;
        };
        // Pango markup in texts from elsewhere must not break a row
        const esc = t => GLib.markup_escape_text(String(t), -1);
        const group = (p, title, description = '') => {
            const g = new Adw.PreferencesGroup({title, description});
            p.add(g);
            return g;
        };
        // show: how a value reads, with its unit
        const slider = (g, key, title, subtitle, lo, hi, show = v => String(v)) => {
            const r = new Adw.ActionRow({title, subtitle});
            const at = new Gtk.Adjustment({lower: lo, upper: hi, step_increment: 1, page_increment: 10});
            const k = new Gtk.Scale({adjustment: at, width_request: 180, valign: Gtk.Align.CENTER});
            // the value in a column of its own, so that all sliders of a group begin at one line
            const n = new Gtk.Label({xalign: 1, width_chars: 9, css_classes: ['dim-label', 'numeric']}), tell = () => (n.label = show(Math.round(at.value)));
            at.connect('value-changed', tell);
            s.bind(key, at, 'value', Gio.SettingsBindFlags.DEFAULT);
            tell();
            k.update_property([Gtk.AccessibleProperty.LABEL, Gtk.AccessibleProperty.DESCRIPTION], [title, subtitle]);
            r.add_suffix(n);
            r.add_suffix(k);
            g.add(r);
        };
        const toggle = (g, key, title, subtitle = '') => {
            const r = new Adw.SwitchRow({title, subtitle});
            s.bind(key, r, 'active', Gio.SettingsBindFlags.DEFAULT);
            g.add(r);
        };
        // Returns a function that puts another list of choices in; the choice so far is always among them
        const choice = (g, key, title, subtitle, opts) => {
            const r = new Adw.ComboRow({title, subtitle, use_markup: false, expression: Gtk.PropertyExpression.new(Gtk.StringObject, null, 'string')});
            let list = [], busy = false;
            const put = all => {
                const now = s.get_string(key);
                busy = true;
                list = all.some(o => o[0] === now) ? all : [...all, [now, now]];
                r.model = Gtk.StringList.new(list.map(o => o[1]));
                r.selected = list.findIndex(o => o[0] === now);
                r.enable_search = list.length > 12;
                busy = false;
            };
            put(opts);
            r.connect('notify::selected', () => !busy && list[r.selected] && s.set_string(key, list[r.selected][0]));
            g.add(r);
            return put;
        };

        const percent = v => `${v}%`, time = v => v < 60 ? w.seconds(v) : v % 60 ? `${w.minutes(Math.floor(v / 60))} ${w.seconds(v % 60)}` : w.minutes(v / 60);
        const a = page(w.look, 'preferences-desktop-appearance-symbolic', 'look');
        const g1 = group(a, w.body, w.bodyHint);
        slider(g1, 'size', w.size, '', 60, 260, v => `${v} px`);
        slider(g1, 'fur', w.fur, '', 0, 100, percent);
        slider(g1, 'eye', w.eye, '', 70, 135, percent);
        slider(g1, 'mean', w.mean, w.meanHint, 0, 100, percent);
        choice(g1, 'iris', w.iris, '', Object.entries(w.irises));
        choice(g1, 'bubble', w.bubble, '', Object.entries(w.bubbles));

        const c = page(w.acts, 'preferences-system-symbolic', 'acts');
        const g2 = group(c, w.desktop);
        slider(g2, 'activity', w.activity, w.activityHint, 0, 100, percent);
        slider(g2, 'sleep-after', w.sleep, w.sleepHint, 15, 600, time);
        toggle(g2, 'fullscreen-hide', w.full, w.fullHint);
        toggle(g2, 'music-dance', w.dance, w.danceHint);
        toggle(g2, 'moods', w.moods, w.moodsHint);
        choice(g2, 'sounds', w.sounds, w.soundsHint, Object.entries(w.soundKinds));
        const g3 = group(c, w.keys);
        const shortcut = (key, title, subtitle) => {
            const row = new Adw.ActionRow({title, subtitle, activatable: true});
            const lab = new Gtk.ShortcutLabel({accelerator: s.get_strv(key)[0] ?? '', disabled_text: w.noKey, valign: Gtk.Align.CENTER});
            row.add_suffix(lab);
            row.connect('activated', () => {
                const d = new Adw.AlertDialog({heading: w.newKey, body: w.newKeyHint});
                d.add_response('x', w.cancel);
                const k = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
                k.connect('key-pressed', (_k, val, code, state) => {
                    const m = state & Gtk.accelerator_get_default_mod_mask();
                    if (val === Gdk.KEY_Escape && !m) {
                        d.close();
                    } else if (val === Gdk.KEY_BackSpace && !m) {
                        s.set_strv(key, []);
                        d.close();
                    } else if (m && Gtk.accelerator_valid(val, m)) {
                        s.set_strv(key, [Gtk.accelerator_name_with_keycode(null, val, code, m)]);
                        d.close();
                    }
                    return true;
                });
                d.add_controller(k);
                d.present(win);
            });
            on(`changed::${key}`, () => (lab.accelerator = s.get_strv(key)[0] ?? ''));
            g3.add(row);
        };
        shortcut('talk', w.talk, w.talkHint);
        shortcut('dictate', w.dictate, w.dictateHint);

        const t = page(w.chat, 'user-available-symbolic', 'chat');
        const g4 = group(t, w.how);
        choice(g4, 'lang', w.lang, w.langHint, [...Object.entries(LOCALES).map(([k, l]) => [k, l.name]), ...Object.entries(ANSWERS), ['auto', w.auto]]);
        slider(g4, 'snark', w.snark, w.snarkHint, 0, 100, percent);
        const g5 = group(t, w.models, w.modelsHint), auto = [['', w.automatic]];
        const chatModel = choice(g5, 'chat-model', w.chatModel, '', auto), fixModel = choice(g5, 'fix-model', w.fixModel, w.fixModelHint, auto);
        const g7 = group(t, w.self, w.selfHint);
        toggle(g7, 'proactive', w.first);
        toggle(g7, 'nudge-news', w.news, w.newsHint);
        toggle(g7, 'nudge-calendar', w.calendar, w.calendarHint);
        toggle(g7, 'nudge-battery', w.battery, w.batteryHint);
        toggle(g7, 'nudge-disk', w.disk, w.diskHint);
        toggle(g7, 'nudge-services', w.services);
        toggle(g7, 'nudge-tasks', w.tasks, w.tasksHint);
        const g8 = group(t, w.voice, w.voiceHint);
        toggle(g8, 'mic-unmute', w.unmute, w.unmuteHint);

        const n = page(w.connectors, 'network-workgroup-symbolic', 'connectors');
        const g9 = group(n, w.connectors, w.conHint);
        let more = `${piUrl()}/`, rows = [];
        const buttons = new Gtk.Box({spacing: 6, valign: Gtk.Align.CENTER}), again = new Gtk.Button({icon_name: 'view-refresh-symbolic', tooltip_text: w.refresh, css_classes: ['flat']}), add = new Gtk.Button({label: w.add, css_classes: ['suggested-action']});
        const open = url => new Gtk.UriLauncher({uri: url}).launch(win, null, null);
        add.connect('clicked', () => open(more));
        buttons.append(again);
        buttons.append(add);
        g9.header_suffix = buttons;
        const show = list => {
            rows.forEach(r => g9.remove(r));
            rows = list;
            rows.forEach(r => g9.add(r));
        };
        // Watching a connector for news: Archeon's plugin finds out by itself how to ask it, which may take a while
        const watch = (name, on) => {
            const k = new Gtk.Switch({active: on.length > 0, valign: Gtk.Align.CENTER, tooltip_text: w.watchHint}), box = new Gtk.Box({spacing: 8, margin_start: 12, valign: Gtk.Align.CENTER});
            box.append(new Gtk.Label({label: w.watch, css_classes: ['dim-label']}));
            box.append(k);
            k.update_property([Gtk.AccessibleProperty.LABEL], [`${name}: ${w.watch}`]);
            let busy = false;
            k.connect('notify::active', async () => {
                if (busy)
                    return;
                busy = true;
                k.sensitive = false;
                try {
                    if (k.active) {
                        const r = await call(http, 'watcher', {action: 'add', connector: name}, stop);
                        if (r.error)
                            throw new Error(r.error);
                        on = [r.watcher?.name ?? name];
                    } else {
                        for (const q of on)
                            await call(http, 'watcher', {action: 'remove', name: q}, stop);
                        on = [];
                    }
                } catch (e) {
                    if (stop.is_cancelled())
                        return;
                    k.active = !k.active;
                    win.add_toast(new Adw.Toast({title: esc(e.status === undefined || e.said ? e.message : w.watchFailed)}));
                }
                k.sensitive = true;
                busy = false;
            });
            return box;
        };
        const load = async () => {
            try {
                const {connectors = [], url} = await call(http, 'connectors', null, stop), {watchers = []} = await call(http, 'watcher', {action: 'list'}, stop).catch(() => ({}));
                more = url || more;
                add.sensitive = true;
                show(connectors.length ? connectors.map(q => {
                    const r = new Adw.ActionRow({title: esc(q.name), subtitle: [q.status === 'connected' ? w.tools(q.tools) : '', w.where[q.where]].filter(Boolean).join(' · ')});
                    r.add_suffix(new Gtk.Label({label: w.status[q.status] ?? q.status, css_classes: [{connected: 'success', failed: 'error', signIn: 'warning'}[q.status] ?? 'dim-label']}));
                    if (q.status === 'connected')
                        r.add_suffix(watch(q.name, watchers.filter(x => x.connector === q.name).map(x => x.name)));
                    return r;
                }) : [new Adw.ActionRow({title: w.conNone, subtitle: w.conNoneHint})]);
            } catch (e) {
                if (stop.is_cancelled())
                    return;
                // Pi not there, not started, or without his plugin
                add.sensitive = !!e.status;
                const r = new Adw.ActionRow({title: w.conOff, subtitle: piRoam() ? w.conOffHint : ''}), b = new Gtk.Button({label: w.howTo, valign: Gtk.Align.CENTER});
                b.connect('clicked', () => open(GUIDE));
                r.add_suffix(b);
                show([r]);
            }
            try {
                const {models = []} = await call(http, 'models', null, stop), all = [...auto, ...models.map(m => [m.id, `${m.name} (${m.provider})`])];
                chatModel(all);
                fixModel(all);
                g5.description = w.modelsHint;
            } catch {
                if (!stop.is_cancelled())
                    g5.description = w.modelsNone;
            }
        };
        again.connect('clicked', () => load());
        // back from the browser, where a connector was just added
        win.connect('notify::is-active', () => win.is_active && load());
        load();

        const v = page(w.privacy, 'security-high-symbolic', 'privacy');
        const g6 = group(v, w.windows, w.windowsHint);
        toggle(g6, 'see-windows', w.see);
        toggle(g6, 'app-browsers', w.browsers, w.browsersHint);
        toggle(g6, 'use-selection', w.selection, w.selectionHint);
        this._blind(win, s, on, w, group(v, w.never, w.neverHint));

        // his bubble may ask for a page
        const turn = () => {
            const at = s.get_string('prefs-page');
            if (at) {
                win.visible_page_name = at;
                s.reset('prefs-page');
            }
        };
        on('changed::prefs-page', turn);
        turn();
    }

    // Apps he must not look at. Kept as window classes, which is what a window tells about itself; shown as apps
    _blind(win, s, on, w, g) {
        const apps = Gio.AppInfo.get_all().filter(a => a.should_show()).sort((a, b) => a.get_display_name().localeCompare(b.get_display_name()));
        const classes = a => [...new Set([a.get_id()?.replace(/\.desktop$/, ''), a.get_startup_wm_class?.()].filter(Boolean))];
        const same = (a, b) => a.toLowerCase() === b.toLowerCase(), has = (a, list) => classes(a).some(c => list.some(q => same(q, c)));
        const icon = a => new Gtk.Image({gicon: a.get_icon() ?? new Gio.ThemedIcon({name: 'application-x-executable'}), pixel_size: 32});
        const plus = new Gtk.Button({icon_name: 'list-add-symbolic', tooltip_text: w.neverAdd, valign: Gtk.Align.CENTER, css_classes: ['flat']});
        g.header_suffix = plus;
        let rows = [];
        const others = new Adw.EntryRow({title: w.neverOther, show_apply_button: true});
        const put = list => s.set_strv('blind-apps', [...new Set(list)]);
        const show = () => {
            rows.forEach(r => g.remove(r));
            const list = s.get_strv('blind-apps'), known = apps.filter(a => has(a, list));
            rows = known.map(a => {
                const r = new Adw.ActionRow({title: GLib.markup_escape_text(a.get_display_name(), -1)});
                const x = new Gtk.Button({icon_name: 'user-trash-symbolic', tooltip_text: w.neverRemove(a.get_display_name()), valign: Gtk.Align.CENTER, css_classes: ['flat']});
                x.connect('clicked', () => put(s.get_strv('blind-apps').filter(c => !classes(a).some(q => same(q, c)))));
                r.add_prefix(icon(a));
                r.add_suffix(x);
                return r;
            });
            others.text = list.filter(c => !known.some(a => has(a, [c]))).join(', ');
            rows.push(others);
            rows.forEach(r => g.add(r));
        };
        others.connect('apply', () => {
            const list = s.get_strv('blind-apps'), known = apps.filter(a => has(a, list));
            put([...list.filter(c => known.some(a => has(a, [c]))), ...others.text.split(',').map(x => x.trim()).filter(Boolean)]);
        });
        on('changed::blind-apps', show);
        show();

        plus.connect('clicked', () => {
            const box = new Gtk.ListBox({selection_mode: Gtk.SelectionMode.NONE, css_classes: ['boxed-list'], margin_top: 12, margin_bottom: 24, margin_start: 12, margin_end: 12, valign: Gtk.Align.START});
            const find = new Gtk.SearchEntry({hexpand: true, placeholder_text: w.neverFind}), bar = new Adw.ToolbarView(), head = new Adw.HeaderBar({title_widget: find});
            const dialog = new Adw.Dialog({title: w.neverAdd, content_width: 420, content_height: 560, child: bar});
            for (const a of apps.filter(q => !has(q, s.get_strv('blind-apps')))) {
                const r = new Adw.ActionRow({title: GLib.markup_escape_text(a.get_display_name(), -1), activatable: true});
                r.add_prefix(icon(a));
                r.name_ = a.get_display_name().toLowerCase();
                r.connect('activated', () => {
                    put([...s.get_strv('blind-apps'), ...classes(a)]);
                    dialog.close();
                });
                box.append(r);
            }
            box.set_filter_func(r => r.name_.includes(find.text.trim().toLowerCase()));
            find.connect('search-changed', () => box.invalidate_filter());
            // Enter takes the first one left
            find.connect('activate', () => {
                for (let i = 0, r = box.get_row_at_index(0); r; r = box.get_row_at_index(++i)) {
                    if (r.get_child_visible()) {
                        r.activate();
                        return;
                    }
                }
            });
            bar.add_top_bar(head);
            bar.content = new Gtk.ScrolledWindow({hscrollbar_policy: Gtk.PolicyType.NEVER, child: box});
            dialog.present(win);
            find.grab_focus();
        });
    }
}

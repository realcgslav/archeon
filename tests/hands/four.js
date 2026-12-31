// A GTK 4 and libadwaita window with one of everything. What really happens to it is written to the file given first.
imports.gi.versions.Gtk = '4.0';
imports.gi.versions.Adw = '1';
const {Gtk, Adw, Gio, GLib} = imports.gi;
const LOG = ARGV[0], title = ARGV[1] ?? 'Everything';
const log = t => {
    const f = Gio.File.new_for_path(LOG).append_to(0, null);
    f.write_all(`${t}\n`, null);
    f.close(null);
};
const app = new Adw.Application({application_id: 'test.archeon.Everything', flags: Gio.ApplicationFlags.NON_UNIQUE});
app.connect('activate', () => {
    const w = new Adw.ApplicationWindow({application: app, title, default_width: 420, default_height: 640});
    for (const [n, f] of Object.entries({save: () => log('saved'), 'delete-all': () => log('deleted all')})) {
        const a = new Gio.SimpleAction({name: n});
        a.connect('activate', f);
        w.add_action(a);
    }
    const pick = new Gio.SimpleAction({name: 'pick', parameter_type: new GLib.VariantType('s')});
    pick.connect('activate', (_a, v) => log(`picked ${v.unpack()}`));
    w.add_action(pick);
    const menu = new Gio.Menu(), sub = new Gio.Menu();
    menu.append('Save', 'win.save');
    menu.append('Pick Red', 'win.pick::red');
    sub.append('Pick Blue', 'win.pick::blue');
    menu.append_submenu('More', sub);
    const bar = new Adw.HeaderBar(), box = new Gtk.Box({orientation: 1, spacing: 6, margin_start: 12, margin_end: 12, margin_bottom: 12});
    bar.pack_end(new Gtk.MenuButton({icon_name: 'open-menu-symbolic', menu_model: menu, tooltip_text: 'Main Menu'}));
    const button = (label, f) => {
        const b = new Gtk.Button({label});
        b.connect('clicked', () => f(b));
        box.append(b);
        return b;
    };
    const name = new Gtk.Entry({placeholder_text: 'Your name'});
    name.connect('activate', () => log(`entered ${name.text}`));
    box.append(name);
    button('Greet', b => {
        log(`greeted ${name.text}`);
        b.label = 'Greeted';
    });
    button('Nothing', () => {});
    button('Send', () => log('sent'));
    button('Twin', () => log('twin 1'));
    button('Twin', () => log('twin 2'));
    button('Off', () => log('off')).sensitive = false;
    button('Another window', () => {
        log('opened');
        new Gtk.Window({title: 'Another', default_width: 200, default_height: 120, transient_for: w, child: new Gtk.Label({label: 'It is here'})}).present();
    });
    button('Ask', () => {
        const d = new Adw.AlertDialog({heading: 'Delete the file?', body: 'It is gone for good.'});
        d.add_response('no', 'Cancel');
        d.add_response('yes', 'OK');
        d.connect('response', (_d, r) => log(`answered ${r}`));
        d.present(w);
    });
    const check = new Gtk.CheckButton({label: 'Agree'}), sw = new Gtk.Switch({halign: 1, tooltip_text: 'Light'});
    check.connect('toggled', () => log(`agree ${check.active}`));
    sw.connect('notify::active', () => log(`light ${sw.active}`));
    box.append(check);
    box.append(sw);
    const pass = new Gtk.PasswordEntry({text: 'hunter2'}), hid = new Gtk.Entry({text: 'hunter3', visibility: false});
    box.append(pass);
    box.append(hid);
    const drop = Gtk.DropDown.new_from_strings(['Red', 'Green', 'Blue']);
    drop.tooltip_text = 'Colour';
    drop.connect('notify::selected', () => log(`colour ${drop.selected_item.string}`));
    box.append(drop);
    const scale = new Gtk.Scale({adjustment: new Gtk.Adjustment({lower: 0, upper: 10, value: 3}), tooltip_text: 'Loudness'}), spin = Gtk.SpinButton.new_with_range(0, 100, 1);
    scale.connect('value-changed', () => log(`loudness ${scale.get_value()}`));
    spin.connect('value-changed', () => log(`count ${spin.value}`));
    box.append(scale);
    box.append(spin);
    const note = new Gtk.TextView({height_request: 50, tooltip_text: 'Note'});
    box.append(note);
    const list = new Gtk.ListBox();
    for (let i = 1; i < 30; i++) {
        const r = new Adw.ActionRow({title: `Row ${i}`, activatable: true});
        r.connect('activated', () => log(`row ${i}`));
        list.append(r);
    }
    box.append(new Gtk.ScrolledWindow({child: list, height_request: 120}));
    const v = new Adw.ToolbarView({content: new Gtk.ScrolledWindow({child: box})});
    v.add_top_bar(bar);
    w.content = v;
    w.present();
    log('ready');
});
app.run([]);

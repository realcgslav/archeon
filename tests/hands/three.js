// A GTK 3 window with a menu bar, for tests/hands.py. What really happens is written to the file given first.
imports.gi.versions.Gtk = '3.0';
const {Gtk, Gio} = imports.gi;
const log = t => {
    const f = Gio.File.new_for_path(ARGV[0]).append_to(0, null);
    f.write_all(`${t}\n`, null);
    f.close(null);
};
Gtk.init(null);
const w = new Gtk.Window({title: 'Three', default_width: 360, default_height: 260}), box = new Gtk.Box({orientation: 1, spacing: 6, margin: 12});
w.add(box);
const bar = new Gtk.MenuBar(), file = new Gtk.MenuItem({label: 'File'}), menu = new Gtk.Menu(), save = new Gtk.MenuItem({label: 'Save'});
save.connect('activate', () => log('3 saved'));
menu.append(save);
file.set_submenu(menu);
bar.append(file);
box.add(bar);
const entry = new Gtk.Entry(), greet = new Gtk.Button({label: 'Greet'}), agree = new Gtk.CheckButton({label: 'Agree'}), pass = new Gtk.Entry({visibility: false, text: 'hunter2'});
entry.connect('activate', () => log(`3 entered ${entry.text}`));
greet.connect('clicked', () => log(`3 greeted ${entry.text}`));
agree.connect('toggled', () => log(`3 agree ${agree.active}`));
const scale = new Gtk.Scale({adjustment: new Gtk.Adjustment({lower: 0, upper: 10, value: 3})});
scale.connect('value-changed', () => log(`3 scale ${scale.get_value()}`));
for (const q of [entry, greet, agree, pass, scale])
    box.add(q);
w.connect('destroy', () => Gtk.main_quit());
w.show_all();
Gtk.main();

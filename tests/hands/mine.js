// The window of the person at the computer: it covers the others and must keep the keyboard. Its text goes to a file.
imports.gi.versions.Gtk = '4.0';
const {Gtk, GLib} = imports.gi;
const app = new Gtk.Application({application_id: 'test.archeon.Mine', flags: 1 << 5});
app.connect('activate', () => {
    const e = new Gtk.Entry();
    e.connect('changed', () => GLib.file_set_contents(ARGV[0], e.text));
    const w = new Gtk.ApplicationWindow({application: app, title: 'Mine', default_width: 1100, default_height: 740, child: e});
    w.present();
});
app.run([]);

// A plain window for the test GNOME: gjs window.js TITLE
imports.gi.versions.Gtk = '4.0';
const {Gtk} = imports.gi;
const app = new Gtk.Application({application_id: `t.w${ARGV[0]}`});
app.connect('activate', () => {
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 12, margin_top: 24, margin_start: 24, margin_end: 24});
    box.append(new Gtk.Label({label: 'Some text in a window'}));
    box.append(new Gtk.Entry({text: ''}));
    const w = new Gtk.ApplicationWindow({application: app, title: ARGV[0], default_width: 420, default_height: 220, child: box});
    w.present();
});
app.run([]);

// For working on him, never part of a package (tests/pack.sh leaves it out). GNOME keeps code it has loaded until you log out, so
// this copies the code under a new name and loads it from there: after a change it is enough to switch the extension off and on.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

const names = dir => {
    const out = [], e = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    for (let i = e.next_file(null); i; i = e.next_file(null))
        out.push(i.get_name());
    e.close(null);
    return out.sort();
};

const drop = dir => {
    for (const n of names(dir)) {
        const f = dir.get_child(n);
        if (f.query_file_type(Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null) === Gio.FileType.DIRECTORY)
            drop(f);
        else
            f.delete(null);
    }
    dir.delete(null);
};

// The class Archeon of the code as it is on the disk now
export const load = async dir => {
    const code = f => f.endsWith('.js') && !['dev.js', 'extension.js', 'prefs.js'].includes(f);
    const files = [...names(dir).filter(code), ...names(dir.get_child('locale')).filter(code).map(f => `locale/${f}`)];
    const text = files.map(f => GLib.file_get_contents(dir.resolve_relative_path(f).get_path())[1]);
    const sum = new GLib.Checksum(GLib.ChecksumType.SHA256);
    files.forEach((f, i) => {
        sum.update(f);
        sum.update(text[i]);
    });
    const base = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_cache_dir(), 'archeon', 'code'])), name = sum.get_string().slice(0, 16), run = base.get_child(name);
    GLib.mkdir_with_parents(run.get_child('locale').get_path(), 0o700);
    files.forEach((f, i) => GLib.file_set_contents(run.resolve_relative_path(f).get_path(), text[i]));
    const {Archeon} = await import(run.get_child('main.js').get_uri());
    names(base).filter(n => n !== name).forEach(n => drop(base.get_child(n)));
    console.log(`archeon: development code ${name}`);
    return Archeon;
};

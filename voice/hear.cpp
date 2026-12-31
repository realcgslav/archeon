// Archeon's ears: records from the microphone while its input is open and, once that closes, prints the text it recognised.
// The recording lives only in this process's memory. TinyASR recognises it on an ordinary processor, in a fraction of a second.
//   hear MODELS LANGUAGE [file.raw]    language: a code from MODELS/languages, or auto
//   output: "L 0.42" loudness, "T text" the result, "E silence|muted|microphone|model" a failure
// MODELS/languages, written by build.sh: one line per language, "code file TinyASR's-code", the main one first.
#include <algorithm>
#include <chrono>
#include <cmath>
#include <csignal>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fcntl.h>
#include <fstream>
#include <iterator>
#include <poll.h>
#include <string>
#include <sys/prctl.h>
#include <sys/wait.h>
#include <thread>
#include <unistd.h>
#include <vector>
#include "tinyasr.h"
#include "tinylid.h"

using std::string;

// The words of an answer: [{"text":"…","start":…,"end":…,"join":true}, …]; join: no space before the word
static string plain(const char *json) {
    string out, word;
    const char *p = json;
    while ((p = strstr(p, "\"text\":\""))) {
        word.clear();
        for (p += 8; *p && *p != '"'; p++) {
            if (*p != '\\') {
                word += *p;
            } else if (*++p == 'u') {
                unsigned c = strtoul(string(p + 1, 4).c_str(), nullptr, 16);
                if (c >= 0x800) word += char(0xE0 | c >> 12), word += char(0x80 | (c >> 6 & 63)), word += char(0x80 | (c & 63));
                else if (c >= 0x80) word += char(0xC0 | c >> 6), word += char(0x80 | (c & 63));
                else word += c < 32 ? ' ' : char(c);
                p += 4;
            } else {
                word += *p == 'n' || *p == 't' || *p == 'r' ? ' ' : *p;
            }
        }
        const char *end = strchr(p, '}');
        if (!out.empty() && string(p, end ? end - p : 0).find("\"join\":true") == string::npos) out += ' ';
        out += word;
    }
    return out;
}

extern "C" void tinyasr_file_set_phrases(tinyasr_file *f, const char *phrases, float score); // from tinyasr.patch

// The user's list of words: lines without comments
static string words(const string &path) {
    std::ifstream in(path);
    string all, line;
    while (std::getline(in, line))
        if (!line.empty() && line[0] != '#') all += line + "\n";
    return all;
}

int main(int argc, char **argv) {
    if (argc < 3) return 2;
    setvbuf(stdout, nullptr, _IOLBF, 0);
    signal(SIGPIPE, SIG_IGN);
    prctl(PR_SET_PDEATHSIG, SIGTERM);
    alarm(150); // whatever happens, it never stays behind
    const string dir = string(argv[1]) + "/", want = argv[2];
    struct Language { string code, file, name; };
    std::vector<Language> all;
    {
        std::ifstream in(dir + "languages");
        for (Language l; in >> l.code >> l.file >> l.name;) all.push_back(l);
    }
    if (all.empty()) {
        puts("E model");
        return 1;
    }
    const char *file = argc > 3 ? argv[3] : nullptr;
    auto load = [&](const Language &l) {
        char why[300] = "";
        auto *m = tinyasr_load_file((dir + l.file).c_str(), (dir + "silero_vad.onnx").c_str(), why, sizeof why);
        if (m) tinyasr_set_threads(m, 4);
        else fprintf(stderr, "%s\n", why);
        return m;
    };
    // the language asked for, else the main one until the voice says otherwise
    const auto asked = std::find_if(all.begin(), all.end(), [&](const Language &l) { return l.code == want || l.name == want; });
    const bool choose = asked == all.end() && all.size() > 1;
    Language lang = asked == all.end() ? all[0] : *asked;
    // the model loads while the user speaks
    tinyasr_models *m = nullptr;
    std::thread ready([&] { m = load(lang); });

    int fd[2];
    pid_t rec = 0;
    if (file) {
        if ((fd[0] = open(file, O_RDONLY)) < 0) _exit(2);
    } else {
        if (pipe(fd)) _exit(1);
        rec = fork();
        if (!rec) {
            prctl(PR_SET_PDEATHSIG, SIGTERM);
            dup2(fd[1], 1);
            close(fd[0]);
            int n = open("/dev/null", O_RDWR);
            dup2(n, 0);
            dup2(n, 2);
            execlp("pw-record", "pw-record", "--raw", "--rate", "16000", "--channels", "1", "--format", "s16", "--latency", "40ms", "-", nullptr);
            _exit(127);
        }
        close(fd[1]);
    }
    std::vector<float> pcm;
    std::vector<char> left;
    bool stop = false;
    size_t told = 0;
    char buf[8192];
    // by the clock too: a microphone that gives nothing would never fill the recording
    const auto until = std::chrono::steady_clock::now() + std::chrono::seconds(95);
    while (!stop && pcm.size() < 16000 * 90 && std::chrono::steady_clock::now() < until) {
        pollfd p[2] = {{fd[0], POLLIN, 0}, {file ? -1 : 0, POLLIN, 0}};
        if (poll(p, 2, 1000) < 0) break;
        if (p[0].revents) {
            ssize_t n = read(fd[0], buf, sizeof buf);
            if (n <= 0) break;
            left.insert(left.end(), buf, buf + n);
            size_t k = left.size() / 2;
            const int16_t *s = reinterpret_cast<const int16_t *>(left.data());
            for (size_t i = 0; i < k; i++) pcm.push_back(s[i] / 32768.f);
            left.erase(left.begin(), left.begin() + k * 2);
            if (!file && pcm.size() - told > 1100) {
                float e = 0;
                for (size_t i = told; i < pcm.size(); i++) e += pcm[i] * pcm[i];
                printf("L %.2f\n", std::min(1.f, std::sqrt(e / (pcm.size() - told)) * 9));
                told = pcm.size();
            }
        }
        if (p[1].revents) stop = read(0, buf, sizeof buf) <= 0;
    }
    if (rec) {
        kill(rec, SIGTERM);
        waitpid(rec, nullptr, 0);
    }
    float peak = 0;
    for (float v : pcm) peak = std::max(peak, std::fabs(v));
    auto end = [&](const char *say) {
        puts(say);
        fflush(stdout);
        ready.detach();
        _exit(0);
    };
    if (pcm.empty()) end("E microphone");
    if (peak < 1e-4f) end("E muted");
    if (pcm.size() < 16000 * .35 || peak < .008f) end("E silence");

    auto t0 = std::chrono::steady_clock::now();
    // a quiet voice is made louder, and half a second of silence is added at the end
    const float g = std::min(12.f, .7f / peak);
    for (float &v : pcm) v *= g;
    ready.join();
    if (!m) {
        puts("E model");
        return 1;
    }
    const char *list = getenv("ARCHEON_WORDS");
    const string names = words(list ? list : dir + "../words.txt");
    const size_t said = pcm.size();
    pcm.resize(said + 8000, 0.f);
    auto hear = [&] {
        string text;
        char why[300] = "";
        auto *f = tinyasr_file_new(m, lang.name.c_str(), 0, why, sizeof why);
        if (!f) return text;
        // names and foreign words the model wouldn't guess by itself
        if (!names.empty()) tinyasr_file_set_phrases(f, names.c_str(), 0);
        tinyasr_file_push(f, pcm.data(), pcm.size());
        tinyasr_file_finish(f);
        while (const char *piece = tinyasr_file_next(f)) {
            string s = plain(piece);
            if (!text.empty() && !s.empty()) text += ' ';
            text += s;
        }
        tinyasr_file_free(f);
        return text;
    };
    auto change = [&](const Language &l) {
        if (l.file != lang.file) {
            auto *other = load(l);
            if (!other) return;
            tinyasr_free(m);
            m = other;
        }
        lang = l;
    };
    const Language *second = nullptr;
    if (choose) {
        // the main language, unless another is clearly heard; one for the whole recording, as the model can't do more
        std::ifstream f(dir + "tinylid.bin", std::ios::binary);
        std::vector<char> b((std::istreambuf_iterator<char>(f)), {});
        string codes;
        for (auto &l : all) codes += (codes.empty() ? "" : ",") + l.name;
        char got[32] = "";
        float sure = 0;
        auto *lid = tinylid_load(reinterpret_cast<const uint8_t *>(b.data()), b.size());
        if (lid && tinylid_detect(lid, pcm.data(), said, codes.c_str(), got, sizeof got, &sure) == 1)
            for (auto &l : all)
                if (l.name == got && l.name != lang.name) second = &l;
        if (second && sure > .85f) {
            change(*second);
            second = nullptr;
        }
    }
    string text = hear();
    // a pack is usually silent about a sentence in another language, so then the next guess gets its turn
    if (text.empty() && choose) {
        change(second ? *second : lang.code == all[0].code ? all[1] : all[0]);
        text = hear();
    }
    if (getenv("ARCHEON_TIME"))
        fprintf(stderr, "%s, %.2f s\n", lang.code.c_str(), std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count());
    printf(text.empty() ? "E silence\n" : "T %s\n", text.c_str());
    fflush(stdout);
    _exit(0);
}

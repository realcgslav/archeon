// Archeon's rhythm: listens to what goes to the speakers (not the microphone) and says when the beat falls.
// The sound lives only in this process's memory; nothing is stored or sent.
//   rhythm [file.f32]   output every half second: "B bpm confidence moment loudness", "S" silence, "E microphone" (see source())
//   moment: one of the beats, in seconds of CLOCK_MONOTONIC (from a file: in seconds of the recording)
#include <algorithm>
#include <cmath>
#include <complex>
#include <csignal>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <deque>
#include <fcntl.h>
#include <sys/prctl.h>
#include <unistd.h>
#include <vector>

using std::vector;
static const int SR = 22050, N = 1024, HOP = 256;
static const double FPS = double(SR) / HOP;

static void fft(vector<std::complex<float>> &a) {
    int n = a.size();
    for (int i = 1, j = 0; i < n; i++) {
        int b = n >> 1;
        for (; j & b; b >>= 1) j ^= b;
        j ^= b;
        if (i < j) std::swap(a[i], a[j]);
    }
    static vector<std::complex<float>> w;
    if (w.empty()) for (int i = 0; i < n / 2; i++) w.push_back(std::polar(1.f, float(-2 * M_PI * i / n)));
    for (int l = 2; l <= n; l <<= 1)
        for (int i = 0; i < n; i += l)
            for (int k = 0; k < l / 2; k++) {
                auto u = a[i + k], v = a[i + k + l / 2] * w[k * (n / l)];
                a[i + k] = u + v;
                a[i + k + l / 2] = u - v;
            }
}

static double at(const vector<float> &v, double i) {
    if (i < 0 || i >= v.size() - 1) return 0;
    int k = i;
    return v[k] + (i - k) * (v[k + 1] - v[k]);
}

// Whether it hangs only on the speakers' output. Easy Effects and the like tend to move it to the microphone.
static int source() {
    FILE *p = popen("pw-link -l 2>/dev/null", "r");
    if (!p) return -1;
    char l[600];
    bool mine = false;
    int good = 0, bad = 0;
    while (fgets(l, sizeof l, p)) {
        if (l[0] != ' ') mine = !strncmp(l, "archeon-rhythm:input", 20);
        else if (mine && strstr(l, "|<-")) (strstr(l, ":monitor_") ? good : bad)++;
    }
    pclose(p);
    return bad ? -1 : good ? 1 : 0;
}

int main(int argc, char **argv) {
    setvbuf(stdout, nullptr, _IOLBF, 0);
    prctl(PR_SET_PDEATHSIG, SIGTERM);
    int in;
    if (argc > 1) {
        in = open(argv[1], O_RDONLY);
    } else {
        int fd[2];
        if (pipe(fd)) return 1;
        if (!fork()) {
            prctl(PR_SET_PDEATHSIG, SIGTERM);
            dup2(fd[1], 1);
            close(fd[0]);
            int n = open("/dev/null", O_RDWR);
            dup2(n, 0);
            dup2(n, 2);
            execlp("pw-record", "pw-record", "--raw", "--rate", "22050", "--channels", "1", "--format", "f32", "--latency", "20ms",
                "-P", "{ stream.capture.sink=true node.dont-move=true node.name=archeon-rhythm media.name=\"Archeon: rhythm\" }", "-", nullptr);
            _exit(127);
        }
        close(fd[1]);
        in = fd[0];
    }
    if (in < 0) return 1;

    // bands of a third of an octave, so the kick, the snare and the cymbals count alike
    vector<int> edge{1};
    for (double f = 60; f < 9000; f *= 1.26) edge.push_back(std::max<int>(edge.back() + 1, std::lround(f * N / SR)));
    const int B = edge.size() - 1;
    vector<float> win(N), pcm, prev(B, 0);
    for (int i = 0; i < N; i++) win[i] = .5f - .5f * std::cos(2 * M_PI * i / N);
    vector<std::complex<float>> z(N);
    std::deque<float> all, low;
    const size_t KEEP = 9 * FPS;
    const double PRE = 1e-4;
    long frames = 0;
    double loud = 0, bpm = 0, rival = 0;
    int votes = 0, quiet = 0;
    float buf[1024];
    size_t have = 0;
    bool sure = argc > 1;
    timespec t0;
    clock_gettime(CLOCK_MONOTONIC, &t0);
    double asked = t0.tv_sec + t0.tv_nsec * 1e-9 - 2.6;
    for (;;) {
        ssize_t n = read(in, reinterpret_cast<char *>(buf) + have, sizeof buf - have);
        if (n <= 0) break;
        if (argc == 1) {
            // until it is known where the sound comes from, all of it is thrown away
            clock_gettime(CLOCK_MONOTONIC, &t0);
            double now = t0.tv_sec + t0.tv_nsec * 1e-9;
            if (now - asked > (sure ? 5 : .3) && now - asked > 0) {
                int k = source();
                asked = now;
                if (k < 0) {
                    puts("E microphone");
                    return 1;
                }
                sure = k > 0;
            }
            if (!sure) {
                have = 0;
                continue;
            }
        }
        have += n;
        size_t k = have / 4;
        pcm.insert(pcm.end(), buf, buf + k);
        std::memmove(buf, buf + k, have - k * 4);
        have -= k * 4;
        while (pcm.size() >= size_t(N)) {
            double e = 0;
            for (int i = 0; i < N; i++) {
                z[i] = pcm[i] * win[i];
                e += pcm[i] * pcm[i];
            }
            e = std::sqrt(e / N);
            pcm.erase(pcm.begin(), pcm.begin() + HOP);
            fft(z);
            float f = 0, b = 0;
            for (int j = 0; j < B; j++) {
                float s = 0;
                for (int i = edge[j]; i < edge[j + 1]; i++) s += std::norm(z[i]);
                float v = std::log(PRE + std::sqrt(s / (edge[j + 1] - edge[j])) / 10), d = std::max(0.f, v - prev[j]);
                prev[j] = v;
                f += d;
                if (j < 5) b += d;
            }
            all.push_back(f / B);
            low.push_back(b / 5);
            if (all.size() > KEEP) all.pop_front(), low.pop_front();
            loud += (e - loud) * .03;
            quiet = e < 5e-4 ? quiet + 1 : 0;
            frames++;
            if (frames % int(FPS / 2)) continue;
            if (quiet > FPS) {
                puts("S");
                all.clear(), low.clear();
                bpm = 0;
                continue;
            }
            const int M = all.size();
            if (M < 2.6 * FPS) continue;
            // takes the background away, so only the beats stay
            vector<float> o(M);
            const int W = FPS * .4;
            double sa = 0, sl = 0, ma = 0, ml = 0;
            for (int i = 0; i < M; i++) ma += all[i], ml += low[i];
            ma /= M, ml /= M;
            for (int i = -W; i < M; i++) {
                if (i + W < M) sa += all[i + W], sl += low[i + W];
                if (i - W - 1 >= 0) sa -= all[i - W - 1], sl -= low[i - W - 1];
                if (i < 0) continue;
                int c = std::min(M - 1, i + W) - std::max(0, i - W) + 1;
                o[i] = std::max(0., all[i] - sa / c) / (ma + 1e-6) + .8 * std::max(0., low[i] - sl / c) / (ml + .02);
            }
            vector<float> g(M);
            for (int i = 0; i < M; i++) g[i] = .25f * o[std::max(0, i - 1)] + .5f * o[i] + .25f * o[std::min(M - 1, i + 1)];
            double mean = 0;
            for (float v : g) mean += v / M;
            vector<float> h(M);
            for (int i = 0; i < M; i++) h[i] = g[i] - mean;
            vector<float> ac(std::min<int>(M * 3 / 4, FPS * 4.4));
            for (size_t l = 0; l < ac.size(); l++) {
                double s = 0;
                for (int i = l; i < M; i++) s += h[i] * h[i - l];
                ac[l] = s / (M - l);
            }
            if (ac[0] <= 0) continue;
            auto rate = [&](double q) {
                double lag = 60 * FPS / q, s = 0, w = 0;
                const double part[] = {1, 1, .5, .8};
                for (int m = 1; m <= 4; m++)
                    if (lag * m < ac.size() - 2) {
                        double top = std::max({at(ac, lag * m), at(ac, lag * m - .7), at(ac, lag * m + .7)});
                        s += part[m - 1] * top, w += part[m - 1];
                    }
                double p = std::log2(q / 118) / .8;
                return s / w / ac[0] * std::exp(-.5 * p * p);
            };
            double best = 0, top = -1;
            for (double q = 66; q < 184; q *= 1.004)
                if (double v = rate(q); v > top) top = v, best = q;
            // a song rarely changes its tempo, so a new one must come up again
            if (!bpm || std::abs(best / bpm - 1) < .035) {
                bpm = bpm ? bpm + (best - bpm) * .35 : best;
                votes = 0;
            } else if (top > rate(bpm) * 1.08) {
                votes = std::abs(best / rival - 1) < .035 ? votes + 1 : 1;
                rival = best;
                if (votes >= 4) bpm = best, votes = 0;
            } else {
                votes = 0;
            }
            // a comb: the exact tempo and the moment of the beat; fresher beats weigh more
            double ph = 0, score = -1, fine = bpm;
            for (double q = bpm * .985; q <= bpm * 1.0151; q += bpm * .0025) {
                const double lag = 60 * FPS / q;
                for (double p = 0; p < lag; p += 1) {
                    double s = 0, w = 0, u = 1;
                    for (double i = M - 1 - p; i > 0; i -= lag, u *= .93) s += u * at(g, i), w += u;
                    if (s / w > score) score = s / w, ph = p, fine = q;
                }
            }
            bpm += (fine - bpm) * .5;
            double conf = std::clamp(rate(bpm) * 1.6, 0., 1.) * std::clamp((score / (mean + 1e-6) - 1) / 1.5, 0., 1.);
            double end;
            if (argc > 1) {
                end = double(frames * HOP + N / 2) / SR;
            } else {
                timespec t;
                clock_gettime(CLOCK_MONOTONIC, &t);
                end = t.tv_sec + t.tv_nsec * 1e-9 - double(pcm.size() + N / 2) / SR;
            }
            printf("B %.2f %.2f %.3f %.3f\n", fine, conf, end - ph / FPS, loud);
        }
    }
}

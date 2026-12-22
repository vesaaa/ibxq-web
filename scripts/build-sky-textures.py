#!/usr/bin/env python3
"""Bake the textures of the sky city (house/assets/tex/):

  cloud.jpg      tileable. r: billowing cloud tops, g: fine billows, b: large soft patches
  cloudbank.jpg  360 degrees of cumulus towers seen from the island, ray-marched through a 3D
                 noise volume. r: light from the day sun, g: light from the evening sky in the
                 west (both already multiplied by coverage), b: coverage
  rock.jpg       tileable cliff rock (grey, tinted in the scene)
  ashlar.jpg     tileable courses of cut stone, made from stone.jpg

    pip install numpy pillow numba
    python3 scripts/build-sky-textures.py [cloud|cloudbank|rock|ashlar ...]
"""
import math, pathlib, sys
import numpy as np
from numba import njit, prange
from PIL import Image

TEX = pathlib.Path(__file__).resolve().parent.parent / "house" / "assets" / "tex"
norm = lambda a: (a - a.min()) / (a.max() - a.min())
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def save(name, *ch, q=86):
    im = np.stack([np.clip(c * 255 + 0.5, 0, 255).astype(np.uint8) for c in ch], -1)
    im = Image.fromarray(im if im.shape[2] == 3 else im[..., 0])
    im.save(TEX / name, quality=q, optimize=True, progressive=True, **({"subsampling": 0} if im.mode == "RGB" else {}))
    print(name, im.size, (TEX / name).stat().st_size // 1024, "KB")

def worley(n, cells, rs):
    """tileable distance to the nearest of cells x cells jittered points, 0 at a point"""
    pts = rs.random((cells, cells, 2))
    y, x = np.mgrid[0:n, 0:n] / n * cells
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    d = np.full((n, n), 9.0); d2 = d.copy()
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            p = pts[(iy + oy) % cells, (ix + ox) % cells]
            e = np.hypot(ix + ox + p[..., 0] - x, iy + oy + p[..., 1] - y)
            d2 = np.where(e < d, d, np.minimum(d2, e)); d = np.minimum(d, e)
    return np.clip(d, 0, 1), np.clip(d2 - d, 0, 1)

def value(n, cells, rs, cy=None):
    cy = cy or cells
    g = rs.random((cy, cells))
    y, x = np.mgrid[0:n, 0:n] / n; x = x * cells; y = y * cy
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - ix, y - iy
    fx, fy = fx * fx * fx * (fx * (fx * 6 - 15) + 10), fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    G = lambda a, b: g[(iy + b) % cy, (ix + a) % cells]
    return (G(0, 0) * (1 - fx) + G(1, 0) * fx) * (1 - fy) + (G(0, 1) * (1 - fx) + G(1, 1) * fx) * fy

def fbm(n, c, rs, oct=5):
    return norm(sum(value(n, c * 2 ** i, rs) * 0.5 ** i for i in range(oct)))

def cloud():
    n, rs = 512, np.random.default_rng(4)
    # heaps on heaps: each octave of rounded cells sits on the one before
    dome = lambda c: 1 - worley(n, c, rs)[0] ** 2
    big = norm(dome(5) * 0.55 + dome(10) * 0.27 + dome(21) * 0.13 + dome(43) * 0.05)
    patches = fbm(n, 3, rs)
    r = norm(big * (0.45 + 0.75 * smooth(0.2, 0.75, patches)))
    g = norm(dome(16) * 0.5 + dome(34) * 0.3 + dome(70) * 0.2)
    save("cloud.jpg", r, g, fbm(n, 4, rs, 6))

def rock():
    n, rs = 512, np.random.default_rng(9)
    yy, xx = np.mgrid[0:n, 0:n]
    def warp(a, wx, wy): return a[(yy + wy.astype(int)) % n, (xx + wx.astype(int)) % n]
    w1, w2 = (fbm(n, 3, rs) - 0.5) * 90, (fbm(n, 3, rs) - 0.5) * 90
    ridge = lambda c, cy: 1 - np.abs(2 * value(n, c, rs, cy) - 1)
    # ledges (long and low) crossed by upright joints, then rubble at smaller sizes
    ledge = warp(norm(ridge(3, 9) + 0.55 * ridge(5, 21) + 0.28 * ridge(9, 44)), w1 * .4, w2 * .5)
    joint = warp(norm(ridge(9, 3) + 0.5 * ridge(19, 6)), w2 * .6, w1 * .4)
    rubble = warp(norm(sum(ridge(c, c) * k for c, k in ((8, 1), (17, .55), (35, .32), (70, .18)))), w1 * .5, w2 * .5)
    h = norm(ledge * 0.5 + joint * 0.33 + rubble * 0.55)
    # light from above on the relief, dark in the hollows
    slope = np.roll(h, 2, 0) - np.roll(h, -2, 0)
    a = 0.16 + 0.62 * h ** 1.25 + np.clip(-slope * 1.5, -0.2, 0.2) + 0.1 * (fbm(n, 5, rs, 7) - 0.5) + 0.05 * (rs.random((n, n)) - 0.5)
    save("rock.jpg", np.clip(a, 0, 1), q=80)

def ashlar():
    n, rs = 512, np.random.default_rng(12)
    src = np.asarray(Image.open(TEX / "stone.jpg").convert("RGB").resize((n, n)), float) / 255
    out = np.zeros((n, n, 3)); y0, rows = 0, 6
    for k in range(rows):                       # six courses, 3-4 stones each, half-lapped
        y1 = round((k + 1) * n / rows); cuts = sorted(rs.uniform(-0.06, 0.06) + (i + (k % 2) * 0.5) / 3.0 for i in range(3))
        for i, c in enumerate(cuts):
            c1 = cuts[i + 1] if i < 2 else cuts[0] + 1
            xs = np.arange(round(c * n), round(c1 * n)); w, h = len(xs), y1 - y0
            sx, sy = rs.integers(0, n, 2)
            st = src[(np.arange(h) + sy) % n][:, (np.arange(w) + sx) % n]; st = st / st.mean((0, 1)) * src.mean((0, 1))
            st = st * rs.uniform(0.86, 1.04) * np.array([1 + rs.uniform(-.012, .012), 1, 1 + rs.uniform(-.02, .012)])
            ex, ey = np.minimum(np.arange(w), w - 1 - np.arange(w)), np.minimum(np.arange(h), h - 1 - np.arange(h))
            e = np.minimum(ex[None], ey[:, None]) + rs.uniform(-.8, .8, (h, w))
            lit = np.where((ey[:, None] < 6) & (np.arange(h)[:, None] < h / 2), 1.12, 1.0)
            st = st * (0.38 + 0.62 * smooth(0.5, 4.5, e))[..., None] * lit[..., None]
            out[y0:y1][:, xs % n] = st
        y0 = y1
    save("ashlar.jpg", *np.moveaxis(np.clip(out, 0, 1), -1, 0), q=80)

# ---------- the cloud bank ----------
@njit(parallel=True, cache=False)
def worley3(n, c, pts):
    o = np.empty((n, n, n), np.float32)
    for z in prange(n):
        for y in range(n):
            for x in range(n):
                px, py, pz = x / n * c, y / n * c, z / n * c; m = 9.0
                for k in range(27):
                    i, j, l = int(px) + k % 3 - 1, int(py) + (k // 3) % 3 - 1, int(pz) + k // 9 - 1
                    q = pts[l % c, j % c, i % c]
                    m = min(m, (i + q[0] - px) ** 2 + (j + q[1] - py) ** 2 + (l + q[2] - pz) ** 2)
                o[z, y, x] = 1 - min(1.0, m)
    return o

@njit(inline="always")
def tri(v, x, y, z):
    n = v.shape[0]; x = (x % 1.0) * n; y = (y % 1.0) * n; z = (z % 1.0) * n
    i, j, k = int(x), int(y), int(z); fx, fy, fz = x - i, y - j, z - k
    i %= n; j %= n; k %= n; a, b, c = (i + 1) % n, (j + 1) % n, (k + 1) % n
    p = (v[k, j, i] * (1 - fx) + v[k, j, a] * fx) * (1 - fy) + (v[k, b, i] * (1 - fx) + v[k, b, a] * fx) * fy
    q = (v[c, j, i] * (1 - fx) + v[c, j, a] * fx) * (1 - fy) + (v[c, b, i] * (1 - fx) + v[c, b, a] * fx) * fy
    return p * (1 - fz) + q * fz

@njit(inline="always")
def shape(x, y, z, S, near, cnt):
    d = -1.0
    for m in range(cnt):
        s = S[near[m]]
        e = 1 - math.sqrt(((x - s[0]) / s[3]) ** 2 + ((y - s[1]) / s[4]) ** 2 + ((z - s[2]) / s[3]) ** 2)
        d = max(d, e * s[3] / 260.0)
    return d

@njit(inline="always")
def dens(x, y, z, S, near, cnt, A, B):
    d = shape(x, y, z, S, near, cnt)
    if d < -0.55: return 0.0
    d = min(d, 0.8) - 0.95 * (1 - tri(A, x / 1100, y / 1100, z / 1100)) + 0.27
    if d < -0.2: return 0.0
    d -= 0.34 * (1 - tri(B, x / 420, y / 420, z / 420))
    return min(1.0, max(0.0, d * 5.0))

@njit(parallel=True, cache=False)
def bank(W, H, e0, e1, S, A, B, suns):
    out = np.zeros((H, W, 3), np.float32)
    for i in prange(W):
        az = (i + 0.5) / W * 2 * math.pi - math.pi; ca, sa = math.cos(az), math.sin(az)
        # only the heaps this column of rays (or its light rays) can meet
        near = np.empty(len(S), np.int64); cnt = 0
        for m in range(len(S)):
            t = S[m, 0] * ca + S[m, 2] * sa; o = abs(-S[m, 0] * sa + S[m, 2] * ca)
            if t > 0 and o < S[m, 3] * 1.6 + 420: near[cnt] = m; cnt += 1
        for j in range(H):
            el = e1 + (e0 - e1) * (j + 0.5) / H; ce, se = math.cos(el), math.sin(el)
            T, L1, L2, t = 1.0, 0.0, 0.0, 1500.0 + 40 * (((i * 0.7549 + j * 0.5698)) % 1.0)
            while t < 7600 and T > 0.015:
                x, y, z = t * ce * ca, t * se, t * ce * sa
                if shape(x, y, z, S, near, cnt) < -0.55: t += 75; continue
                r = dens(x, y, z, S, near, cnt, A, B)
                if r <= 0.0: t += 28; continue
                step = 22.0; a = 1 - math.exp(-r * step * 0.02)
                for q in range(2):
                    od, u = 0.0, 24.0
                    for _ in range(7):
                        od += dens(x + suns[q, 0] * u, y + suns[q, 1] * u, z + suns[q, 2] * u, S, near, cnt, A, B) * u * 0.55; u *= 1.5
                    li = 0.72 * math.exp(-od * 0.012) + 0.28 * math.exp(-od * 0.0025)      # single plus soft multiple scattering
                    if q == 0: L1 += T * a * li
                    else: L2 += T * a * li
                T *= 1 - a; t += step
            out[j, i, 0] = L1; out[j, i, 1] = L2; out[j, i, 2] = 1 - T
    return out

def cloudbank():
    rs = np.random.default_rng(21)
    A = sum(worley3(96, c, rs.random((c, c, c, 3))) * w for c, w in ((4, .6), (8, .28), (16, .12)))
    B = sum(worley3(96, c, rs.random((c, c, c, 3))) * w for c, w in ((6, .6), (13, .28), (26, .12)))
    A, B = (norm(v).astype(np.float32) for v in (A, B))
    # towers: piles of ellipsoids [x, y, z, radius, half height], wide at the foot; between
    # them a low rolling bank. Bearings and sizes are placed by hand for the opening view.
    S = []
    towers = [(-2.30, 5000, 1600), (-1.95, 6200, 900), (-2.75, 5600, 1050), (-1.35, 5400, 1350), (-0.75, 6000, 850), (-0.2, 5300, 1250),
              (0.35, 6100, 800), (0.85, 5400, 1500), (1.45, 6000, 950), (1.95, 5300, 1250), (2.5, 6100, 800), (2.98, 5500, 1300)]
    for az, r, h in towers:
        cx, cz = math.cos(az) * r, math.sin(az) * r
        S.append((cx, h * 0.08, cz, h * 0.72, h * 0.5))      # a solid core, so no sky shows through the pile
        for k in range(26):
            f = rs.random() ** 0.8; spread = (1 - f) ** 0.8 * h * 1.05 + 150
            a = rs.random() * 6.283; q = spread * math.sqrt(rs.random())
            rad = (0.30 - 0.13 * f) * h * rs.uniform(0.75, 1.25) + 60
            S.append((cx + math.cos(a) * q, f * h * 0.92 - 120, cz + math.sin(a) * q, rad, rad * rs.uniform(0.8, 1.05)))
    for k in range(110):
        a, r = k / 110 * 6.283 + rs.uniform(-.03, .03), rs.uniform(4200, 6400); rad = rs.uniform(170, 330)
        S.append((math.cos(a) * r, rs.uniform(-190, -60), math.sin(a) * r, rad * 1.35, rad * .8))
    nv = lambda v: np.array(v, float) / np.linalg.norm(v)
    suns = np.stack([nv((7, 15, 15)), nv((-19, 7, 6))])
    W, H = 4096, 272
    o = bank(W, H, math.radians(-1.0), math.radians(19.0), np.array(S), A, B, suns)
    save("cloudbank.jpg", o[..., 0], o[..., 1], o[..., 2], q=84)

if __name__ == "__main__":
    for f in sys.argv[1:] or ["cloud", "cloudbank", "rock", "ashlar"]: globals()[f]()

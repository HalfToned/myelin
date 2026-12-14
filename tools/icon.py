"""Makes every Myelin icon and logo from the anatomy brain.

    npm run site    # writes website/brain.bin, which this reads
    npm run icons

Writes build/ (app icons for Mac, Windows, Linux), site-src/img/ (favicon,
touch icon) and brand/ (logo files and the Stripe product image).
"""
import os, subprocess, tempfile, numpy as np
from PIL import Image, ImageFilter, ImageDraw
from scipy.ndimage import maximum_filter, gaussian_filter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'website', 'brain.bin')
if not os.path.exists(SRC):
    raise SystemExit('website/brain.bin is missing: run `npm run site` first.')

p = np.fromfile(SRC, dtype=np.int16).reshape(-1, 3) / 32767.0
x, y, z = p[:, 0], p[:, 1], p[:, 2]

# Side view: front-back across, up-down vertical. Tilt a touch so it reads as 3D.
yaw = np.radians(-18)
u = z * np.cos(yaw) + x * np.sin(yaw)
d = -z * np.sin(yaw) + x * np.cos(yaw)          # depth
v = y

# Keep only the surface facing us: drop points well behind the front-most point nearby.
G = 90
gu = ((u - u.min()) / (u.max() - u.min()) * (G - 1)).astype(int)
gv = ((v - v.min()) / (v.max() - v.min()) * (G - 1)).astype(int)
front = np.full((G, G), -9.0); np.maximum.at(front, (gv, gu), d)
front = maximum_filter(front, 3)
surf = d > front[gv, gu] - 0.22


def brain_layer(size, span, dot=3, keep=1.0, glow=0.18, solid=False):
    """White points on transparent, brain filling `span` of the width."""
    S = size * 2
    rng = np.random.default_rng(7)
    sel = (rng.random(len(u)) < keep) & (surf if not solid else True)
    uu, vv, dd = u[sel], v[sel], d[sel]
    lo_u, hi_u, lo_v, hi_v = u.min(), u.max(), v.min(), v.max()
    sc = span * S / max(hi_u - lo_u, hi_v - lo_v)
    cu, cv = (lo_u + hi_u) / 2, (lo_v + hi_v) / 2
    px = ((uu - cu) * sc + S / 2).astype(int)
    py = ((cv - vv) * sc + S / 2).astype(int)
    near = 0.62 + 0.38 * (dd - d.min()) / (d.max() - d.min())
    acc = np.zeros((S, S))
    ok = (px >= 0) & (px < S) & (py >= 0) & (py < S)
    np.maximum.at(acc, (py[ok], px[ok]), near[ok])
    img = Image.fromarray((acc * 255).astype(np.uint8))
    if solid:
        den = np.zeros((S, S)); np.add.at(den, (py[ok], px[ok]), 1)
        b = gaussian_filter(den, S / 140); b /= np.percentile(b[b > 0], 99)
        edge = np.clip((b - 0.10) * 12, 0, 1)                       # crisp silhouette
        tex = gaussian_filter(den, S / 500); tex /= np.percentile(tex[tex > 0], 99)
        a = 255 * edge * (0.78 + 0.22 * np.clip(tex, 0, 1))
    else:
        core = np.asarray(img.filter(ImageFilter.MaxFilter(dot)).filter(ImageFilter.GaussianBlur(dot * 0.35)), float)
        halo = np.asarray(img.filter(ImageFilter.GaussianBlur(S / 60)), float)
        a = np.clip(core + halo * glow * 9, 0, 255)
    lay = Image.new('RGBA', (S, S), (255, 255, 255, 0))
    lay.putalpha(Image.fromarray(a.astype(np.uint8)))
    return lay.resize((size, size), Image.LANCZOS)


def tile(size, mark):
    """macOS-style rounded square: 824/1024 plate, near-black, faint edge."""
    S = size * 4
    m = round(S * 100 / 1024); r = round(S * 185 / 1024)
    base = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sh = Image.new('L', (S, S), 0)
    ImageDraw.Draw(sh).rounded_rectangle([m, m + S * 0.012, S - m, S - m + S * 0.012], r, fill=110)
    base.paste((0, 0, 0, 255), (0, 0), sh.filter(ImageFilter.GaussianBlur(S * 0.012)))
    plate = Image.new('L', (S, S), 0)
    ImageDraw.Draw(plate).rounded_rectangle([m, m, S - m, S - m], r, fill=255)
    grad = Image.linear_gradient('L').resize((S, S)).point(lambda t: 10 + t * 8 // 255)
    fill = Image.merge('RGBA', (grad, grad, grad, Image.new('L', (S, S), 255)))
    base.paste(fill, (0, 0), plate)
    edge = Image.new('L', (S, S), 0)
    ImageDraw.Draw(edge).rounded_rectangle([m, m, S - m, S - m], r, outline=46, width=max(2, S // 512))
    base.paste((255, 255, 255, 255), (0, 0), edge.point(lambda t: t * 255 // 255 if t else 0).point(lambda t: min(t, 40)))
    base = base.resize((size, size), Image.LANCZOS)
    base.alpha_composite(mark)
    return base



def square(size, mark, bg=(10, 10, 11, 255)):
    """Full-bleed black square, for places that round the corners themselves."""
    im = Image.new('RGBA', (size, size), bg)
    im.alpha_composite(mark)
    return im


if __name__ == '__main__':
    N = 1024
    B = lambda *p: os.path.join(ROOT, 'build', *p)
    I = lambda *p: os.path.join(ROOT, 'site-src', 'img', *p)
    K = lambda *p: os.path.join(ROOT, 'brand', *p)
    os.makedirs(K(), exist_ok=True)

    fine = brain_layer(N, 0.66, dot=5, keep=0.8)                 # 512 px and up
    mid = brain_layer(N, 0.66, dot=7, keep=0.85, glow=0.22)      # 64 to 256 px
    small = brain_layer(N, 0.66, solid=True)                    # 16 to 48 px
    big, med, sml = tile(N, fine), tile(N, mid), tile(N, small)
    at = lambda im, s: im.resize((s, s), Image.LANCZOS)
    pick = lambda s: big if s >= 512 else med if s >= 64 else sml

    # Mac: .icns from an iconset, each size from the version drawn for it.
    with tempfile.TemporaryDirectory() as t:
        iset = os.path.join(t, 'Myelin.iconset'); os.mkdir(iset)
        for s in (16, 32, 128, 256, 512):
            at(pick(s), s).save(os.path.join(iset, f'icon_{s}x{s}.png'))
            at(pick(s * 2), s * 2).save(os.path.join(iset, f'icon_{s}x{s}@2x.png'))
        subprocess.run(['iconutil', '-c', 'icns', iset, '-o', B('icon.icns')], check=True)
    # Windows: .ico with its own small sizes. Linux and the About panel: icon.png.
    ico = [at(pick(s), s) for s in (256, 128, 64, 48, 32, 24, 16)]
    ico[0].save(B('icon.ico'), sizes=[(i.width, i.height) for i in ico], append_images=ico[1:])
    at(med, 512).save(B('icon.png'))
    big.save(B('icon-1024.png'))

    # Website.
    at(sml, 64).save(I('favicon.png'))
    at(square(N, brain_layer(N, 0.74, dot=7, keep=0.85, glow=0.22)), 180).convert('RGB').save(I('icon-180.png'))

    # Brand kit.
    big.save(K('myelin-icon-1024.png'))
    square(N, brain_layer(N, 0.72, dot=5, keep=0.8)).convert('RGB').save(K('myelin-stripe-1024.png'))
    brain_layer(2048, 0.94, dot=9, keep=0.8, glow=0.12).save(K('myelin-mark-white.png'))
    ink = brain_layer(2048, 0.94, dot=9, keep=0.8, glow=0.12); r, g, b, a = ink.split()
    Image.merge('RGBA', (r.point(lambda _: 0), g.point(lambda _: 0), b.point(lambda _: 0), a)).save(K('myelin-mark-black.png'))
    print('Icons written to build/, site-src/img/ and brand/.')

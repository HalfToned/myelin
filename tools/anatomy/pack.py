"""Pack the points sampled from Z-Anatomy into renderer/anatomy.js.

  1. blender -b --factory-startup --disable-autoexec Startup.blend --python export_blend.py -- anat.json
  2. python3 pack.py anat.json ../../renderer/anatomy.js

Anatomy data: Z-Anatomy (CC BY-SA 4.0), derived from BodyParts3D (CC BY-SA 2.1 Japan).
The packed file is shared under CC BY-SA 4.0; see renderer/anatomy-LICENSE.txt."""
import json, sys, math, base64, struct, random

random.seed(11)
d = json.load(open(sys.argv[1]))
S = d['surface']

# The cord's axis, from the centre of the dura at each height.
dura = S['dura']
bands = {}
for p in dura: bands.setdefault(round(p[1] * 50), []).append(p)
axis = {k: (sum(p[0] for p in v) / len(v), sum(p[2] for p in v) / len(v)) for k, v in bands.items()}
ks = sorted(axis)
def ax(y):
    k = min(max(round(y * 50), ks[0]), ks[-1])
    while k not in axis: k += 1
    return axis[k]

BOTTOM = 0.9
def keep_r(y): return 0.05 + 0.05 * min(1, max(0, (1.45 - y) / 0.5))
lines = []
for l in d['lines']:
    if l['g'] == 'limb': continue
    seg = []
    def flush():
        if len(seg) > 1: lines.append((l['g'], seg[:]))
        seg.clear()
    for p in l['pts']:
        if p[1] < BOTTOM: ok = False
        elif l['g'] == 'cranial': ok = math.dist(p, [0, 1.5, -0.01]) < 0.06 and p[2] < 0.015
        else:
            a = ax(p[1]); ok = math.hypot(p[0] - a[0], p[2] - a[1]) < keep_r(p[1])
        if ok: seg.append(p)
        else: flush()
    flush()
lines.append(('cord', [[axis[k][0], k / 50, axis[k][1]] for k in ks]))

PART = {'cerebrum': 0, 'cerebellum': 1, 'brainstem': 2, 'diencephalon': 3}
brain = [(p, PART[g]) for g in PART for p in S.get(g, [])]
random.shuffle(brain)
brain = brain[:120000]
ganglia = [p for p in S.get('roots', []) if p[1] > BOTTOM]
dura = [p for p in dura if p[1] > BOTTOM]

# Fit the whole figure to y in [-1.3, 1.3], centred on the cord in x and z.
allp = [p for p, _ in brain] + dura + [q for _, s in lines for q in s]
y0, y1 = min(p[1] for p in allp), max(p[1] for p in allp)
fs, cy = 2.6 / (y1 - y0), (y0 + y1) / 2
cx = ax(1.3)[0]
cz = (min(p[2] for p in allp) + max(p[2] for p in allp)) / 2
def fit(p): return [(p[0] - cx) * fs, (p[1] - cy) * fs, (p[2] - cz) * fs]

Q = 16384
def pack(points):
    b = bytearray()
    for p in points:
        for v in fit(p): b += struct.pack('<h', max(-32767, min(32767, round(v * Q))))
    return base64.b64encode(bytes(b)).decode()

G = {'cord': 0, 'roots': 1, 'trunk': 2, 'plexus': 3, 'cranial': 4, 'autonomic': 5}
out = {
    'q': 1 / Q,
    'brain': pack([p for p, _ in brain]),
    'brainPart': base64.b64encode(bytes(k for _, k in brain)).decode(),
    'dura': pack(dura),
    'ganglia': pack(ganglia),
    'lines': pack([q for _, s in lines for q in s]),
    'lineLen': [len(s) for _, s in lines],
    'lineKind': [G[g] for g, _ in lines],
}
with open(sys.argv[2], 'w') as f:
    f.write('/* Anatomy data: Z-Anatomy (CC BY-SA 4.0, https://www.z-anatomy.com), derived from\n'
            '   BodyParts3D, The Database Center for Life Science (CC BY-SA 2.1 Japan).\n'
            '   Points sampled from the brain, spinal dura, spinal ganglia and nerve curves.\n'
            '   This file is shared under CC BY-SA 4.0. Built by tools/anatomy/pack.py. */\n')
    f.write('window.NM = window.NM || {};\nwindow.NM.ANATOMY = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('brain', len(brain), 'dura', len(dura), 'ganglia', len(ganglia), 'lines', len(lines), 'pts', sum(len(s) for _, s in lines))

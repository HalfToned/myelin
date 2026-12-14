import bpy, json, sys, random
from mathutils import Vector
from mathutils.geometry import interpolate_bezier
random.seed(7)
out_path = sys.argv[-1]

def chain(o):
    c = []; p = o.parent
    while p: c.append(p.name); p = p.parent
    return c[::-1]

def group(o):
    ch = chain(o)
    if len(ch) < 3 or ch[0] != 'Nervous system & Sense organs.g': return None
    a = ch[1]; b = ch[2] if len(ch) > 2 else ''; c3 = ch[3] if len(ch) > 3 else ''
    n = o.name
    if a == 'Central nervous system.g':
        if b == 'Brain.g':
            if c3 == 'Cerebrum.g':
                d = ch[4] if len(ch) > 4 else ''
                return 'diencephalon' if d == 'Diencephalon.g' else 'cerebrum'
            if c3 == 'Cerebellum.g': return 'cerebellum'
            if c3 == 'Brainstem.g': return 'brainstem'
            return 'brain'
        if b == 'Spinal cord.g': return 'cord'
        if b == 'Meninges.g' and n.startswith('Spinal dura'): return 'dura'
        return None
    if a == 'Peripheral nervous system.g':
        if b == 'Cranial nerves.g': return 'cranial'
        if b == 'Spinal nerves.g':
            sub = c3
            if sub in ('Brachial plexus.g', 'Lumbosacral plexus.g'):
                d = ch[4] if len(ch) > 4 else ''
                if 'Supraclavicular part' in d or 'Roots' in n or 'trunk of brachial' in n or 'division of' in n: return 'plexus'
                return 'limb'
            return 'trunk'
        if b in ('Roots of nerves.g', 'Ganglia.g'): return 'roots'
        if b == 'Autonomic division of peripheral nervous system.g': return 'autonomic'
    return None

def conv(v):  # Blender Z-up to y-up, facing +z
    return [round(v.x, 5), round(v.z, 5), round(-v.y, 5)]

dg = bpy.context.evaluated_depsgraph_get()
tris = []  # (area, a, b, c, gi)
groups = []
lines = []
for o in bpy.data.objects:
    g = group(o)
    if not g: continue
    mw = o.matrix_world
    if o.type == 'MESH':
        if g in ('dura',): pass
        me = o.data
        me.calc_loop_triangles()
        vs = [mw @ v.co for v in me.vertices]
        for t in me.loop_triangles:
            a, b, c = (vs[i] for i in t.vertices)
            ar = (b - a).cross(c - a).length * 0.5
            if ar > 0: tris.append((ar, a, b, c, g, o.name))
    elif o.type == 'CURVE':
        for sp in o.data.splines:
            pts = []
            if sp.type == 'BEZIER':
                bp = sp.bezier_points
                segs = len(bp) - 1 + (1 if sp.use_cyclic_u else 0)
                for i in range(segs):
                    p0, p1 = bp[i], bp[(i + 1) % len(bp)]
                    seg = interpolate_bezier(p0.co, p0.handle_right, p1.handle_left, p1.co, 10)
                    pts += seg if i == 0 else seg[1:]
            else:
                pts = [Vector(p.co[:3]) for p in sp.points]
            if len(pts) >= 2:
                lines.append({'name': o.name, 'g': g, 'pts': [conv(mw @ p) for p in pts]})

# area-weighted surface samples per group
by = {}
for t in tris: by.setdefault(t[4], []).append(t)
want = {'cerebrum': 160000, 'cerebellum': 40000, 'brainstem': 14000, 'diencephalon': 6000, 'brain': 3000, 'cord': 14000, 'dura': 8000, 'roots': 4000, 'cranial': 2000, 'trunk': 2000, 'plexus': 1000, 'limb': 1000, 'autonomic': 1000}
samples = {}
import bisect
for g, ts in by.items():
    cum = []; s = 0
    for t in ts: s += t[0]; cum.append(s)
    n = want.get(g, 2000); pts = []
    for _ in range(n):
        t = ts[min(len(ts) - 1, bisect.bisect_left(cum, random.random() * s))]
        u, v = random.random(), random.random()
        if u + v > 1: u, v = 1 - u, 1 - v
        p = t[1] + (t[2] - t[1]) * u + (t[3] - t[1]) * v
        pts.append(conv(p))
    samples[g] = pts
json.dump({'surface': samples, 'lines': lines, 'meshes': sorted(set((t[4], t[5]) for t in tris))}, open(out_path, 'w'))
print('surface', {g: len(v) for g, v in samples.items()}, 'lines', len(lines))
import collections
print(collections.Counter(l['g'] for l in lines))

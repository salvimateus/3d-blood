"""The control cage of the warrior's head: the trainer's cage (../trainer/tools/cage.py), reshaped
into an adult woman of about 35 and moved to the head space of the film.

usage: python3 -I tools/face_cage.py preview.png [levels] [--marks] [--blood src/face_cage.blood]

This file is the source of the face. --blood writes what src/face.blood subdivides: the points and
faces of the cage, the edge of the eyelids and the line of the brows.
"""
import math
import sys

from PIL import Image, ImageDraw

V = {}     # name -> [x, y, z, share of lip color, share of the lid bone, nostril shade]
F = []     # faces as lists of names


def p(name, x, y, z, lip=0.0):
    V[name] = [x, y, z, lip, 0.0, 0.0]
    return name


# Eyes: one eyeball of 12 mm radius; the lids are fitted on it.
EX, EY, EZ, R = 0.0290, 1.7000, 0.0655, 0.0134


def on_ball(x, y, over):
    r = R + over
    return EZ + math.sqrt(max(r * r - (x - EX) ** 2 - (y - EY) ** 2, 0.0))


def eye():
    # Ring order: inner corner, five points on the upper lid, outer corner, five on the lower lid.
    margin = [(0.0168, 1.6988, 0.0752),
              (0.0207, 1.7022, None), (0.0257, 1.7043, None), (0.0312, 1.7047, None), (0.0367, 1.7042, None), (0.0420, 1.7025, None),
              (0.0462, 1.7010, 0.0712),
              (0.0420, 1.6967, None), (0.0367, 1.6951, None), (0.0312, 1.6947, None), (0.0257, 1.6953, None), (0.0207, 1.6968, None)]
    # The lid itself, then the crease above and the fold below, then the rim of the orbit.
    lid = [(0.0148, 1.6990, 0.0757),
           (0.0196, 1.7056, 0.0792), (0.0250, 1.7084, 0.0813), (0.0312, 1.7091, 0.0817), (0.0378, 1.7081, 0.0806), (0.0440, 1.7053, 0.0756),
           (0.0486, 1.7012, 0.0700),
           (0.0438, 1.6944, 0.0742), (0.0376, 1.6919, 0.0785), (0.0312, 1.6914, 0.0795), (0.0248, 1.6920, 0.0790), (0.0194, 1.6944, 0.0775)]
    fold = [(0.0130, 1.6994, 0.0775),
            (0.0182, 1.7076, 0.0800), (0.0246, 1.7101, 0.0798), (0.0314, 1.7108, 0.0797), (0.0386, 1.7100, 0.0786), (0.0456, 1.7076, 0.0738),
            (0.0515, 1.7014, 0.0682),
            (0.0458, 1.6916, 0.0728), (0.0386, 1.6882, 0.0765), (0.0312, 1.6874, 0.0778), (0.0240, 1.6885, 0.0778), (0.0178, 1.6918, 0.0776)]
    rim = [(0.0108, 1.7006, 0.0808),
           (0.0150, 1.7118, 0.0880), (0.0238, 1.7140, 0.0902), (0.0332, 1.7148, 0.0896), (0.0428, 1.7136, 0.0858), (0.0518, 1.7100, 0.0765),
           (0.0568, 1.7012, 0.0668),
           (0.0520, 1.6872, 0.0710), (0.0420, 1.6822, 0.0760), (0.0320, 1.6810, 0.0772), (0.0228, 1.6830, 0.0775), (0.0160, 1.6890, 0.0790)]
    def wider(ring):
        # Larger eyes, set closer: the gap between them is about one eye width.
        out = [(EX + (x - 0.0315) * 1.12, y, z) for x, y, z in ring]
        # The inner corner reaches further in, so that more white shows beside the nose.
        for i, reach in ((0, 0.0024), (1, 0.0010), (11, 0.0010)):
            x, y, z = out[i]
            out[i] = (max(x - reach, 0.0086), y, z)
        return out

    margin, lid, fold, rim = wider(margin), wider(lid), wider(fold), wider(rim)
    margin = [(x, y, z if z is not None else on_ball(x, y, 0.0017)) for x, y, z in margin]
    inside = [(x, y, z - 0.0016) if i in (0, 6) else (x, y, on_ball(x, y, 0.0001)) for i, (x, y, z) in enumerate(margin)]
    rings = [inside, margin, lid, fold, rim]
    names = []
    for r, ring in enumerate(rings):
        names.append([p(f'e{r}_{i}', *q) for i, q in enumerate(ring)])
    for r in range(len(names) - 1):
        for i in range(12):
            j = (i + 1) % 12
            F.append([names[r][i], names[r][j], names[r + 1][j], names[r + 1][i]])
    return names[-1]


def strip(a, b):
    """Joins two chains of points with quads, and triangles where their counts differ."""
    i = j = 0
    while i < len(a) - 1 or j < len(b) - 1:
        fa = (i + 1) / (len(a) - 1) if i < len(a) - 1 else 2.0
        fb = (j + 1) / (len(b) - 1) if j < len(b) - 1 else 2.0
        if abs(fa - fb) < 0.5 / max(len(a), len(b)) + 1e-9:
            face = [a[i], a[i + 1], b[j + 1], b[j]]
            i += 1
            j += 1
        elif fa < fb:
            face = [a[i], a[i + 1], b[j]]
            i += 1
        else:
            face = [a[i], b[j + 1], b[j]]
            j += 1
        face = [n for k, n in enumerate(face) if n != face[k - 1]]
        if len(face) >= 3:
            F.append(face)


def chain(prefix, points, lip=0.0):
    return [p(f'{prefix}{i}', *q, lip=lip) if isinstance(q, tuple) else q for i, q in enumerate(points)]


def build():
    orbit = eye()

    # The profile, from the crown down the face to the throat, then up the back of the head.
    mid = {
        'crown': (0, 1.8262, -0.006), 'top1': (0, 1.8215, 0.028), 'top2': (0, 1.8065, 0.057),
        'hair': (0, 1.7775, 0.0790), 'fore': (0, 1.7450, 0.0872), 'glab': (0, 1.7165, 0.0915),
        'nasion': (0, 1.7040, 0.0860), 'bridge1': (0, 1.6900, 0.0928), 'bridge2': (0, 1.6760, 0.1000),
        'super': (0, 1.6668, 0.1058), 'tip': (0, 1.6600, 0.1082), 'under': (0, 1.6553, 0.1048),
        'colum': (0, 1.6530, 0.0970), 'subnas': (0, 1.6505, 0.0915),
        'phil': (0, 1.6448, 0.0918),
        'chinfold': (0, 1.6170, 0.0858), 'chin1': (0, 1.6085, 0.0888), 'pogon': (0, 1.6015, 0.0902),
        'menton': (0, 1.5928, 0.0822), 'under_chin': (0, 1.5895, 0.0640), 'throat': (0, 1.5860, 0.0470),
        'neck_f': (0, 1.5560, 0.0455),
        'back1': (0, 1.8170, -0.052), 'back2': (0, 1.7900, -0.090), 'back3': (0, 1.7480, -0.1055),
        'back4': (0, 1.7040, -0.1020), 'back5': (0, 1.6650, -0.0860), 'back6': (0, 1.6300, -0.0630),
        'neck_b': (0, 1.5560, -0.0600),
    }
    for name, q in mid.items():
        p(name, *q)

    # Mouth: columns from the middle to the corner.
    xs = [0.0, 0.0062, 0.0122, 0.0188, 0.0245]

    def line(prefix, ys, zs, lip, first=None, xx=xs):
        out = [first] if first else [p(prefix + '0', 0, ys[0], zs[0], lip)]
        out += [p(f'{prefix}{i}', xx[i], ys[i], zs[i], lip) for i in range(1, len(ys))]
        return out

    corner = p('corner', 0.0252, 1.6343, 0.08, 0.5)
    seam = line('s', [1.6312, 1.6317, 1.6318, 1.6320], [0.0880, 0.0878, 0.0860, 0.0830], 1.0) + [corner]
    up_in = line('ui', [1.6330, 1.6336, 1.6335, 1.6333], [0.0924, 0.0920, 0.0898, 0.0852], 1.0) + [corner]
    up_mid = line('um', [1.6353, 1.6364, 1.6357, 1.6345], [0.0942, 0.0940, 0.0912, 0.0858], 1.0) + [corner]
    up_top = line('ut', [1.6376, 1.6390, 1.6376, 1.6354], [0.0938, 0.0937, 0.0906, 0.0854], 0.55) + [corner]
    lo_in = line('li', [1.6294, 1.6298, 1.6302, 1.6311], [0.0918, 0.0910, 0.0888, 0.0848], 1.0) + [corner]
    lo_mid = line('lm', [1.6263, 1.6267, 1.6280, 1.6302], [0.0940, 0.0933, 0.0902, 0.0852], 1.0) + [corner]
    lo_bot = line('lb', [1.6222, 1.6228, 1.6247, 1.6283], [0.0906, 0.0900, 0.0878, 0.0838], 0.55) + [corner]
    for a, b in [(up_top, up_mid), (up_mid, up_in), (up_in, seam), (seam, lo_in), (lo_in, lo_mid), (lo_mid, lo_bot)]:
        strip(a, b)

    # The loop around the mouth: philtrum, nasolabial fold and the fold under the lip.
    cheil = p('mo_c', 0.0318, 1.6345, 0.0768)
    mo_up = ['phil', p('mo1', 0.0068, 1.6448, 0.0920), p('mo2', 0.0140, 1.6450, 0.0880), p('mo3', 0.0224, 1.6432, 0.0832), p('mo4', 0.0296, 1.6390, 0.0782), cheil]
    mo_lo = ['chinfold', p('mo5', 0.0080, 1.6172, 0.0856), p('mo6', 0.0160, 1.6188, 0.0832), p('mo7', 0.0240, 1.6222, 0.0796), p('mo8', 0.03, 1.6285, 0.0768), cheil]
    strip(mo_up, up_top)
    strip(lo_bot, mo_lo)

    # Nose: the side of the bridge, the dome of the tip, the wing and the nostril.
    side_top = ['nasion', p('nb0', 0.0052, 1.7040, 0.0842)]
    br1 = ['bridge1', p('nb1', 0.0062, 1.69, 0.0902), p('nj1', 0.0108, 1.6895, 0.0822)]
    br2 = ['bridge2', p('nb2', 0.0066, 1.6762, 0.0968), p('nj2', 0.0122, 1.6755, 0.0832)]
    sup = ['super', p('nb3', 0.0073, 1.6668, 0.1018), p('nj3', 0.0130, 1.6668, 0.0884)]
    tipr = ['tip', p('nb4', 0.0074, 1.6602, 0.1040), p('wt', 0.0132, 1.6645, 0.095), p('wo', 0.0176, 1.6588, 0.0892)]
    undr = ['under', p('nb5', 0.0050, 1.6556, 0.1012), p('wr', 0.0112, 1.6560, 0.0990), p('wb', 0.0167, 1.654, 0.0884)]
    colr = ['colum', p('nh', 0.0030, 1.6548, 0.0962), p('nr', 0.0094, 1.6543, 0.0946), p('wc', 0.0136, 1.6516, 0.0868)]
    subr = ['subnas', p('sn1', 0.0062, 1.6508, 0.0902), p('sn2', 0.0112, 1.6505, 0.0866), 'wc3']
    subr[-1] = colr[-1]
    strip(['glab', p('g1', 0.0068, 1.7165, 0.0906)], side_top)
    strip(side_top, br1[:2])
    F.append([side_top[-1], br1[2], br1[1]])
    strip(br1, br2)
    strip(br2, sup)
    strip(sup, tipr)
    strip(tipr, undr)
    # The hole of the nostril, pushed up into the nose.
    strip(undr[:2], colr[:2])
    deep = p('nostril', 0.0068, 1.6585, 0.0962)
    F.append(['nb5', 'wr', deep])
    F.append(['wr', 'nr', deep])
    F.append(['nr', 'nh', deep])
    F.append(['nh', 'nb5', deep])
    strip(undr[2:], colr[2:])
    strip(colr, subr)
    F.append(['subnas', 'phil', 'mo1', 'sn1'])
    F.append(['sn1', 'mo1', 'mo2', 'sn2'])
    F.append(['sn2', 'mo2', 'wc'])

    # Between the eye and the nose.
    nose_side = ['g1', 'nb0', 'nj1', 'nj2', 'nj3', 'wt', 'wo', 'wb', 'wc']

    # Outline of the face: forehead, temple, cheek bone, side of the cheek, jaw, chin.
    brow = ['glab', p('br1', 0.0140, 1.7188, 0.0925), p('br2', 0.0250, 1.7215, 0.0930), p('br3', 0.0368, 1.7216, 0.0900), p('br4', 0.0478, 1.7188, 0.0830), p('br5', 0.0575, 1.7130, 0.0705)]
    # Orbit ring to brow above it.
    strip(['glab', orbit[1], orbit[2], orbit[3], orbit[4], orbit[5]], brow)
    F.append(['glab', 'g1', orbit[0], orbit[1]])
    F.append(['g1', 'nb0', orbit[0]])
    strip([orbit[0], orbit[11], orbit[10], orbit[9], orbit[8], orbit[7], orbit[6]],
          ['nj1', p('cu1', 0.0165, 1.6765, 0.0808), p('cu2', 0.0250, 1.6712, 0.0802), p('cu3', 0.0345, 1.6700, 0.0798),
           p('cu4', 0.0448, 1.6712, 0.0764), p('cu5', 0.056, 1.6775, 0.0692), p('cu6', 0.0645, 1.692, 0.056)])
    F.append(['nb0', 'nj1', orbit[0]])
    F.append([orbit[5], orbit[6], p('ot', 0.065, 1.702, 0.052), brow[-1]])
    F.append([orbit[6], 'cu6', 'ot'])

    # Cheek: from the line under the eye down to the mouth loop.
    under_eye = ['nj1', 'cu1', 'cu2', 'cu3', 'cu4', 'cu5', 'cu6']
    mid_cheek = ['nj3', p('ck1', 0.02, 1.659, 0.0796), p('ck2', 0.0300, 1.6550, 0.0798), p('ck3', 0.0412, 1.654, 0.076), p('ck4', 0.0535, 1.658, 0.0662), p('ck5', 0.0642, 1.67, 0.0475)]
    strip(['nj1', 'nj2', 'nj3'], ['nj1', 'cu1'])
    strip(under_eye[1:], mid_cheek)
    F.append(['nj3', 'wo', 'ck1'])
    F.append(['wo', 'wb', 'wc', 'ck1'])
    low_cheek = ['wc', p('lc1', 0.0208, 1.6478, 0.0832), p('lc2', 0.0322, 1.6412, 0.0762), p('lc3', 0.0415, 1.6370, 0.0692), p('lc4', 0.0525, 1.64, 0.056), p('lc5', 0.0618, 1.65, 0.0385)]
    strip(['wc', 'ck1', 'ck2', 'ck3', 'ck4', 'ck5'], low_cheek)
    # Low cheek to the mouth loop.
    strip(['wc', 'mo2', 'mo3', 'mo4', cheil], ['wc', 'lc1', 'lc2'])

    # Jaw: the loop from below the ear to the chin.
    jaw = [p('jw0', 0.0605, 1.643, 0.015), p('jw1', 0.0605, 1.6215, 0.0215), p('jw2', 0.0522, 1.6085, 0.044), p('jw3', 0.042, 1.5992, 0.063), p('jw4', 0.0298, 1.5955, 0.0778), p('jw5', 0.0158, 1.5935, 0.0822), 'menton']
    above_jaw = [low_cheek[-1], p('aj1', 0.0586, 1.633, 0.0448), p('aj2', 0.0496, 1.623, 0.0604), p('aj3', 0.04, 1.616, 0.0718), p('aj4', 0.029, 1.6108, 0.0808), p('aj5', 0.0156, 1.6062, 0.0872), 'pogon']
    strip(above_jaw, jaw)
    # Chin and the space between mouth, cheek and jaw.
    strip(['chinfold', 'mo5', 'mo6'], ['chin1', p('ch1', 0.01, 1.6092, 0.0872), p('ch2', 0.0188, 1.611, 0.0846)])
    strip(['chin1', 'ch1', 'ch2'], ['pogon', 'aj5'])
    strip(['mo6', 'mo7', 'mo8', cheil], ['ch2', 'aj4', 'aj3', 'aj2'])
    F.append(['ch2', 'aj5', 'aj4'])
    strip([cheil, 'lc2', 'lc3', 'lc4', 'lc5'], ['aj2', 'aj2', 'aj1', low_cheek[-1]])

    # Forehead above the brows.
    fore = ['fore', p('f1', 0.0175, 1.7452, 0.0866), p('f2', 0.0340, 1.7455, 0.0830), p('f3', 0.0490, 1.7445, 0.0725), p('f4', 0.0605, 1.7420, 0.0560)]
    hairl = ['hair', p('h1', 0.0170, 1.7780, 0.0780), p('h2', 0.0330, 1.7790, 0.0725), p('h3', 0.0462, 1.7745, 0.0615), p('h4', 0.0558, 1.7625, 0.047)]
    strip(brow, fore + [p('tm0', 0.0655, 1.7195, 0.0478)])
    strip(fore, hairl)
    up1 = ['top2', p('t1', 0.0180, 1.8045, 0.0555), p('t2', 0.0355, 1.7990, 0.0480), p('t3', 0.0510, 1.7925, 0.0375), p('t4', 0.06, 1.779, 0.027)]
    up2 = ['top1', p('u1', 0.0200, 1.8190, 0.0270), p('u2', 0.0395, 1.8125, 0.0225), p('u3', 0.052, 1.801, 0.0165), p('u4', 0.0628, 1.7885, 0.0085)]
    top = ['crown', p('c1', 0.0215, 1.8232, -0.008), p('c2', 0.0392, 1.815, -0.01), p('c3', 0.0552, 1.803, -0.012), p('c4', 0.0665, 1.7885, -0.014)]
    strip(hairl, up1)
    strip(up1, up2)
    strip(up2, top)

    # The side: temple and cheek bone, to the line in front of the ear.
    front_edge = ['f4', 'tm0', 'ot', 'cu6', 'ck5', 'lc5']
    ear_front = [p('ea0', 0.0705, 1.7390, 0.0240), p('ea1', 0.0700, 1.7185, 0.0200), p('ea2', 0.0700, 1.7000, 0.0165), p('ea3', 0.0692, 1.6850, 0.0125), p('ea4', 0.0665, 1.6680, 0.0095), 'jw0']
    strip(['br5', 'ot'], ['tm0', 'ot'])
    strip(front_edge, ear_front)
    F.append(['h4', 'f4', 'ea0', p('sd0', 0.0672, 1.7590, 0.0280)])
    F.append(['h4', 'sd0', 't4'])

    # Around the skull to the back: one meridian for each outline point.
    ring_a = ['t4', 'sd0', 'ea0', 'ea1', 'ea2', 'ea3', 'ea4', 'jw0', 'jw1']
    side = [p('sa0', 0.0702, 1.7685, -0.004), p('sa1', 0.0742, 1.7560, -0.004), p('sa2', 0.0752, 1.7390, -0.010), p('sa3', 0.0742, 1.7180, -0.012),
            p('sa4', 0.0728, 1.6990, -0.013), p('sa5', 0.0706, 1.6820, -0.014), p('sa6', 0.0660, 1.6640, -0.014), p('sa7', 0.0592, 1.6440, -0.014), p('sa8', 0.0540, 1.6245, -0.008)]
    strip(ring_a, side)
    F.append(['t4', 'u4', 'c4', 'sa0'])
    back_a = [p('ba0', 0.0642, 1.7625, -0.05), p('ba1', 0.0706, 1.7590, -0.052), p('ba2', 0.0712, 1.7390, -0.056), p('ba3', 0.0696, 1.7180, -0.055),
              p('ba4', 0.0668, 1.6990, -0.052), p('ba5', 0.0626, 1.6810, -0.047), p('ba6', 0.0570, 1.6630, -0.042), p('ba7', 0.0520, 1.6440, -0.037), p('ba8', 0.0505, 1.6245, -0.030)]
    strip(side, back_a)
    F.append(['c4', p('bt', 0.057, 1.7895, -0.05), 'ba0', 'sa0'])
    back_b = [p('bb0', 0.0420, 1.7840, -0.090), p('bb1', 0.0430, 1.7660, -0.0945), p('bb2', 0.0440, 1.7450, -0.0975), p('bb3', 0.0435, 1.7220, -0.0965),
              p('bb4', 0.0415, 1.7010, -0.0925), p('bb5', 0.0390, 1.6810, -0.0850), p('bb6', 0.0370, 1.6620, -0.0765), p('bb7', 0.0360, 1.6420, -0.0650), p('bb8', 0.0380, 1.6230, -0.0520)]
    strip(back_a, back_b)
    centre = ['back2', p('bm1', 0, 1.7700, -0.1010), 'back3', p('bm3', 0, 1.7250, -0.1045), 'back4', p('bm5', 0, 1.6840, -0.0950), 'back5', p('bm7', 0, 1.6480, -0.0745), 'back6']
    strip(back_b, centre)

    # Top of the back.
    b1 = ['back1', p('k1', 0.0230, 1.8140, -0.052), p('k2', 0.0455, 1.8065, -0.051), 'c3', 'c4']
    strip(['crown', 'c1', 'c2', 'c3', 'c4'], ['back1', 'k1', 'k2', p('k3', 0.0455, 1.8055, -0.04), 'bt'])
    strip(['back1', 'k1', 'k2', 'k3', 'bt'], ['back2', p('k4', 0.0220, 1.7885, -0.0900), 'bb0', 'ba0', 'ba0'])
    F.append(['back2', 'k4', 'bb0'])

    # The neck: rings that go down into the neck of the body.
    jaw_ring = ['throat', p('nk1', 0.0150, 1.5880, 0.0465), 'jw4', 'jw3', 'jw2', 'jw1']
    strip(['menton', 'jw5', 'jw4'], ['under_chin', p('uc1', 0.0138, 1.5898, 0.0635), p('uc2', 0.0285, 1.592, 0.061)])
    strip(['under_chin', 'uc1', 'uc2'], ['throat', 'nk1', p('nk2', 0.0285, 1.5920, 0.0420)])
    F.append(['jw4', 'jw3', 'uc2'])
    F.append(['jw3', 'jw2', 'nk2', 'uc2'])
    F.append(['jw2', 'jw1', p('nk3', 0.0448, 1.602, 0.015), 'nk2'])
    F.append(['jw1', 'sa8', p('nk4', 0.0505, 1.603, -0.008), 'nk3'])
    neck_line = ['throat', 'nk1', 'nk2', 'nk3', 'nk4', p('nk5', 0.0485, 1.605, -0.03), p('nk6', 0.0380, 1.6000, -0.052), p('nk7', 0.0200, 1.5960, -0.062), p('nk8', 0, 1.5950, -0.0660)]
    F.append(['sa8', 'ba8', 'nk5', 'nk4'])
    F.append(['ba8', 'bb8', 'nk6', 'nk5'])
    F.append(['bb8', 'back6', 'nk7', 'nk6'])
    F.append(['back6', 'nk8', 'nk7'])
    low = ['neck_f', p('lw1', 0.0190, 1.5560, 0.0415), p('lw2', 0.0370, 1.5560, 0.0300), p('lw3', 0.0485, 1.5565, 0.013), p('lw4', 0.0535, 1.557, -0.008),
           p('lw5', 0.0520, 1.5575, -0.030), p('lw6', 0.0400, 1.5575, -0.048), p('lw7', 0.0210, 1.5570, -0.058), 'neck_b']
    strip(neck_line, low)
    deeper = [p(f'nb_low{i}', V[n][0], V[n][1] - 0.040, V[n][2]) for i, n in enumerate(low)]
    strip(low, deeper)


SCULPTED = ('e', 'nb', 'nj', 'w', 'nr', 'nh', 'sn', 'mo', 's', 'ui', 'um', 'ut', 'li', 'lm', 'lb', 'br', 'cu', 'ck')


def relax(verts, faces, rounds):
    """Taubin smoothing of the cranium."""
    near = [set() for _ in verts]
    for f in faces:
        for i in range(len(f)):
            near[f[i]].add(f[i - 1])
            near[f[i - 1]].add(f[i])
    free = [i for i, v in enumerate(verts) if (v[1] > 1.745 or (v[2] < 0.0 and v[1] > 1.62)) and near[i]]
    for _ in range(rounds):
        for step in (0.55, -0.57):
            moved = {i: [verts[i][d] + step * (sum(verts[j][d] for j in near[i]) / len(near[i]) - verts[i][d]) for d in range(3)] for i in free}
            for i, q in moved.items():
                verts[i][:3] = q
    for v in verts:
        if abs(v[0]) < 1e-6:
            v[0] = 0.0


def channels():
    """The upper lid follows its bone, most at the edge; the nostrils are dark inside."""
    for ring, share in ((0, 1.0), (1, 1.0), (2, 0.62), (3, 0.12)):
        for i in range(1, 6):
            V[f'e{ring}_{i}'][4] = share
    V['nostril'][5] = 1.0
    V['corner'][5] = 0.30
    for name in ('nb5', 'wr', 'nr', 'nh'):
        V[name][5] = 0.45


def ramp(a, b, v):
    t = min(max((v - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


# name -> change of (x, y, z), for the planes of the face, the nose and the mouth.
PLANES = {
    'br1': (0, 0, 0.0006), 'br2': (0, 0, 0.0014), 'br3': (0, 0, 0.0014), 'br4': (0, 0, 0.0008), 'br5': (-0.001, 0, -0.001),
    'cu3': (0, 0, 0.0008), 'cu4': (0.0006, 0, 0.0022), 'cu5': (0, 0, 0.0014), 'ck3': (0, 0, 0.0008), 'ck4': (0, 0, 0.0008),
    'ck5': (-0.0012, 0, -0.002), 'lc2': (0, 0, -0.0012), 'lc3': (-0.0012, 0, -0.0032), 'lc4': (-0.0018, 0, -0.0034), 'lc5': (-0.001, 0, -0.002),
    'aj1': (-0.0008, 0, -0.0012), 'aj2': (0, 0, -0.0010), 'jw1': (0.0022, -0.0006, -0.001), 'jw2': (0.001, -0.0006, 0),
    'mo3': (0, 0, -0.0008), 'mo4': (0, 0, -0.0010), 'lc1': (0, 0, 0.0006), 'ck1': (0, 0, -0.0004), 'ck2': (0, 0, 0.0004),
    # A narrower bridge with flat sides, and a smaller tip.
    'nb0': (-0.0006, 0, 0), 'nb1': (-0.0011, 0, 0.0002), 'nb2': (-0.0012, 0, 0.0002), 'nb3': (-0.0010, 0, 0),
    'nj1': (-0.0010, 0, -0.0010), 'nj2': (-0.0012, 0, -0.0010), 'nj3': (-0.0008, 0, -0.0006),
    'nb4': (-0.0010, 0, 0), 'wt': (-0.0008, 0, 0), 'wo': (-0.0008, 0, 0), 'wb': (-0.0006, 0, 0), 'nb5': (-0.0004, 0, 0),
    # A fuller upper lip with its bow.
    'ut0': (0, -0.0006, 0.0004), 'ut1': (0, 0.0006, 0.0008), 'ut2': (0, 0.0004, 0.0004), 'um0': (0, -0.0001, 0.0010), 'um1': (0, 0.0002, 0.0012),
    'um2': (0, 0.0001, 0.0008), 'ui0': (0, 0, 0.0005), 'ui1': (0, 0, 0.0006), 'lm0': (0, 0, 0.0004), 'lm1': (0, 0, 0.0004),
}


# The mouth: a center tubercle and two peaks above, two soft volumes below, corners that
# sink into the cheek and a philtrum between two ridges.
MOUTH = {
    's0': (0, -0.0004, 0.0004), 'ui0': (0, -0.0004, 0.0008), 'um0': (0, -0.0002, 0.0006), 'ut0': (0, -0.0002, -0.0002),
    'ui1': (0, 0, -0.0001), 'um1': (0, 0, -0.0002), 'ut1': (0, 0.0002, 0.0002), 'ut2': (0, 0.0001, 0),
    'li0': (0, -0.0002, -0.0004), 'lm0': (0, 0, -0.0007), 'lm1': (0, -0.0002, 0.0006), 'lm2': (0, -0.0001, 0.0006),
    'lb1': (0, -0.0002, 0.0002), 'lb0': (0, 0.0002, -0.0004),
    'corner': (0, 0.0005, -0.0018), 'mo_c': (-0.0008, 0.0006, 0.0004), 's3': (0, 0.0003, -0.0008), 'um3': (0, 0, -0.0006), 'lm3': (0, 0, -0.0006),
    'phil': (0, 0, -0.0009), 'mo1': (-0.0022, 0.0003, 0.0009), 'subnas': (0, 0, -0.0002), 'chinfold': (0, 0, -0.0007), 'mo5': (0, 0, -0.0004),
    # The lower lids sit a little high, as in a light smile, and the cheeks lift under them.
    'e1_8': (0, 0.0005, 0), 'e1_9': (0, 0.0007, 0), 'e1_10': (0, 0.0005, 0), 'e0_8': (0, 0.0005, 0), 'e0_9': (0, 0.0007, 0), 'e0_10': (0, 0.0005, 0),
    'e2_9': (0, 0.0004, 0.0002), 'cu3': (0, 0.0004, 0.0004), 'cu4': (0, 0.0004, 0.0003),
}


def shape_planes():
    for name, delta in MOUTH.items():
        for k in range(3):
            V[name][k] += delta[k]
    # A fuller upper skull, so that the crown reads round.
    for v in V.values():
        v[0] *= 1.0 + 0.050 * ramp(1.728, 1.768, v[1])

    for name, delta in PLANES.items():
        for k in range(3):
            V[name][k] += delta[k]
    # The cheeks and the jaw are 6 % narrower, and the neck keeps its size.
    for v in V.values():
        weight = ramp(1.584, 1.602, v[1]) * ramp(1.722, 1.692, v[1]) * ramp(0.020, 0.046, abs(v[0]))
        v[0] *= 1.0 - 0.060 * weight


# name -> change of (x, y, z) for the woman: a softer brow, a finer nose, high cheekbones over a
# lean cheek, a tired line at the mouth, and lids that narrow against the sun.
WARRIOR = {
    'glab': (0, 0, -0.0014), 'g1': (0, 0, -0.0012), 'br1': (0, -0.0010, -0.0012), 'br2': (0, -0.0002, -0.0016),
    'br3': (0, 0.0004, -0.0016), 'br4': (0, 0.0004, -0.0012), 'br5': (-0.0006, 0, -0.0008),
    'tip': (0, 0.0006, -0.0012), 'super': (0, 0, -0.0012), 'bridge2': (0, 0, -0.0010), 'bridge1': (0, 0, -0.0004),
    'under': (0, 0.0004, -0.0008), 'nb4': (-0.0002, 0.0004, -0.0008), 'nb5': (-0.0002, 0.0003, -0.0006),
    'wt': (-0.0006, 0.0003, -0.0006), 'wo': (-0.0011, 0, -0.0004), 'wb': (-0.0011, 0, -0.0002), 'wr': (-0.0006, 0.0002, -0.0004),
    'wc': (-0.0007, 0, 0), 'nr': (-0.0004, 0, 0),
    'cu3': (0.0003, 0, 0.0008), 'cu4': (0.0010, 0.0004, 0.0012), 'cu5': (0.0010, 0.0003, 0.0009), 'ck4': (0.0008, 0, 0.0006),
    'ck5': (0.0007, 0, 0), 'ck2': (0, 0, -0.0004), 'lc2': (-0.0006, 0, -0.0012), 'lc3': (-0.0008, 0, -0.0012),
    'lc1': (0, 0, -0.0004), 'mo3': (0, 0, -0.0006), 'mo4': (0, 0, -0.0006), 'mo2': (0, 0, -0.0004),
    'ut0': (0, 0.0002, 0.0002), 'ut1': (0, 0.0003, 0.0003), 'um0': (0, 0, 0.0002), 'um1': (0, 0, 0.0002),
    'lm0': (0, -0.0006, 0.0006), 'lm1': (0, -0.0006, 0.0005), 'lm2': (0, -0.0004, 0.0003), 'lb0': (0, -0.0008, 0),
    'lb1': (0, -0.0007, 0), 'lb2': (0, -0.0004, 0), 'corner': (0, -0.0007, 0), 'mo_c': (0, -0.0005, 0),
    'pogon': (0, 0, -0.0008), 'menton': (0, 0.0008, -0.0006),
}
# The upper lid comes down a little and the lower one up: a squint, without a smile.
UPPER_LID = {1: -0.0006, 2: -0.0009, 3: -0.0009, 4: -0.0008, 5: -0.0005}
LOWER_LID = {7: -0.0001, 8: -0.0002, 9: -0.0002, 10: -0.0002, 11: 0.0}


# The eyes of the warrior: larger than the trainer's, on a ball set back so that the front stays.
BIG, EYE_BACK = 1.07, 0.0009


def woman():
    for name, delta in WARRIOR.items():
        for k in range(3):
            V[name][k] += delta[k]
    # A woman's brow hardly stands out: the ridge goes back to meet the forehead of the skull.
    for name in ('glab', 'g1', 'br1', 'br2', 'br3', 'br4'):
        V[name][2] -= 0.0026
    for i in range(1, 6):
        V[f'e4_{i}'][2] -= 0.0016
    # Closed lips: the meeting row comes forward and the two inner rows toward each other.
    for i in range(4):
        V[f's{i}'][2] += 0.0030 - 0.0007 * i
        V[f'ui{i}'][1] -= 0.0007
        V[f'li{i}'][1] += 0.0013
    V['corner'][1] -= 0.0011
    V['mo_c'][1] -= 0.0008
    # The dark of the closed mouth sits on the row where the lips meet.
    for i, shade in enumerate((0.55, 0.55, 0.50, 0.35)):
        V[f's{i}'][5] = shade
    # The mouth sits a little back in profile.
    for name, v in V.items():
        if name[:2] in ('s0', 's1', 's2', 's3', 'ui', 'um', 'ut', 'li', 'lm', 'lb') and name != 'subnas':
            v[2] -= 0.0009
    for i, lift in UPPER_LID.items():
        for ring, share in ((0, 1.0), (1, 1.0), (2, 0.6), (3, 0.2)):
            V[f'e{ring}_{i}'][1] += lift * share
    for i, lift in LOWER_LID.items():
        for ring, share in ((0, 1.0), (1, 1.0), (2, 0.5)):
            V[f'e{ring}_{i}'][1] += lift * share
    # Lower corners and pressed lips: no trace of a smile.
    for name, drop in (('corner', 0.0050), ('mo_c', 0.0042), ('s3', 0.0036), ('um3', 0.0027), ('lm3', 0.0022), ('s2', 0.0011)):
        V[name][1] -= drop
    for name in ('um0', 'um1', 'ut1', 'ut2'):
        V[name][1] -= 0.0004
        V[name][2] -= 0.0003
    for name in ('lm0', 'lm1', 'lb0', 'lb1'):
        V[name][1] += 0.0003
    # The inner brow comes down: tired and set.
    V['br1'][1] -= 0.0022
    V['glab'][1] -= 0.0006
    # Lids a little narrower against the sun.
    for i, lift in ((1, -0.0002), (2, -0.0006), (3, -0.0007), (4, -0.0006), (5, -0.0002)):
        for ring, share in ((0, 1.0), (1, 1.0), (2, 0.6), (3, 0.2)):
            V[f'e{ring}_{i}'][1] += lift * share
    for i, lift in ((8, 0.0002), (9, 0.0003), (10, 0.0002)):
        for ring, share in ((0, 1.0), (1, 1.0), (2, 0.5)):
            V[f'e{ring}_{i}'][1] += lift * share
    # Larger eyes: the opening, its folds and the ball under them grow together.
    for ring, grow in ((0, BIG), (1, BIG), (2, BIG), (3, 1.05), (4, 1.03)):
        for i in range(12):
            v = V[f'e{ring}_{i}']
            v[0] = EX + (v[0] - EX) * grow
            v[1] = EY + (v[1] - EY) * grow
    for ring, over in ((0, 0.0001), (1, 0.0017)):
        for i in range(12):
            if i in (0, 6):
                continue
            v = V[f'e{ring}_{i}']
            r = R * BIG + over
            # Past the edge of the ball, toward the corners, the lid keeps its own depth.
            v[2] = max(EZ - EYE_BACK + math.sqrt(max(r * r - (v[0] - EX) ** 2 - (v[1] - EY) ** 2, 0.0)), v[2] - 0.0006)
    # Beside the inner corner the ball no longer reaches: the lids run straight from the corner to
    # the ball, or they would leave a pit.
    for i, side in ((1, 2), (11, 10)):
        for ring in (0, 1):
            V[f'e{ring}_{i}'][2] = V[f'e{ring}_0'][2] + 0.45 * (V[f'e{ring}_{side}'][2] - V[f'e{ring}_0'][2])
    # Rounder, wider wings of the nose.
    for name, out, back in (('wt', 0.0006, 0.0), ('wo', 0.0011, -0.0003), ('wb', 0.0012, -0.0002), ('wc', 0.0005, 0.0), ('nr', 0.0003, 0.0)):
        V[name][0] += out
        V[name][2] += back
    # The jaw edge: the cheek above it falls in, the edge drops, the throat under it draws back.
    for name in ('aj1', 'aj2', 'aj3', 'aj4'):
        V[name][0] *= 0.972
        V[name][2] -= 0.0012
    for name in ('jw1', 'jw2', 'jw3', 'jw4'):
        V[name][1] -= 0.0014
    for name in ('uc2', 'nk2', 'nk3'):
        V[name][0] *= 0.88
        V[name][1] += 0.0006
    for name, v in V.items():
        if name.startswith('e'):
            continue
        # A narrower chin.
        chin = ramp(1.628, 1.602, v[1]) * ramp(0.004, 0.018, abs(v[0])) * ramp(0.035, 0.065, v[2])
        v[0] *= 1.0 - 0.11 * chin
        # A narrower jaw and chin, and smaller planes under the mouth.
        jaw = ramp(1.652, 1.612, v[1]) * ramp(0.004, 0.030, abs(v[0])) * ramp(0.0, 0.045, v[2])
        v[0] *= 1.0 - 0.085 * jaw


def head_space(q):
    """From the trainer's body space (eyes at y 1.70) to the film's head space (eyes at 0). The
    face keeps its height; the dome above the brow is lower, to meet the film's skull."""
    up = q[1] - 1.70
    if up > 0.022:
        up = 0.022 + (up - 0.022) * (0.086 / 0.104)
    elif up < 0:
        up *= 0.962
    return [q[0], up, q[2]]


def mirrored():
    """The full head: the written half and its mirror, joined on the middle line."""
    channels()
    shape_planes()
    woman()
    names = list(V)
    index = {n: i for i, n in enumerate(names)}
    verts = [list(V[n]) for n in names]
    mirror = []
    for i, v in enumerate(list(verts)):
        if abs(v[0]) < 1e-9:
            mirror.append(i)
        else:
            mirror.append(len(verts))
            verts.append([-v[0]] + v[1:])
    faces = []
    for f in F:
        ids = [index[n] for n in f]
        ids = [a for k, a in enumerate(ids) if a != ids[k - 1]]
        if len(ids) >= 3:
            faces.append(ids)
            faces.append([mirror[i] for i in reversed(ids)])
    return verts, faces


def orient(verts, faces):
    """Gives all faces the same winding, facing out."""
    edges = {}
    for k, f in enumerate(faces):
        for i in range(len(f)):
            edges.setdefault(frozenset((f[i], f[i - 1])), []).append(k)
    bad = [e for e, fs in edges.items() if len(fs) > 2]
    if bad:
        names = list(V)
        print('edges with more than two faces:', [tuple(names[i] for i in e if i < len(names)) for e in bad][:12])
    done = [False] * len(faces)
    for seed in range(len(faces)):
        if done[seed]:
            continue
        done[seed] = True
        part, stack = [seed], [seed]
        while stack:
            k = stack.pop()
            f = faces[k]
            for i in range(len(f)):
                a, b = f[i - 1], f[i]
                for other in edges[frozenset((a, b))]:
                    if other == k or done[other]:
                        continue
                    g = faces[other]
                    # A neighbour must run along the shared edge the other way.
                    if any(g[j - 1] == a and g[j] == b for j in range(len(g))):
                        faces[other] = g[::-1]
                    done[other] = True
                    part.append(other)
                    stack.append(other)
        volume = 0.0
        for k in part:
            f = faces[k]
            a = verts[f[0]]
            for i in range(1, len(f) - 1):
                b, c = verts[f[i]], verts[f[i + 1]]
                ax, ay, az = a[0], a[1] - 1.70, a[2]
                bx, by, bz = b[0], b[1] - 1.70, b[2]
                cx, cy, cz = c[0], c[1] - 1.70, c[2]
                volume += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)
        if volume < 0:
            for k in part:
                faces[k] = faces[k][::-1]
    names = list(V)
    holes = [tuple(names[i] for i in e) for e, fs in edges.items() if len(fs) == 1 and all(i < len(names) for i in e)]
    holes = [h for h in holes if not all(n.startswith('e0_') for n in h) and not all(n.startswith(('lw', 'neck_')) for n in h)]
    if holes:
        print('holes:', holes)
    open_edges = sum(1 for fs in edges.values() if len(fs) == 1)
    return faces, open_edges


def subdivide(verts, faces):
    """One step of Catmull-Clark; open edges keep their own curve."""
    n = len(verts)
    dims = len(verts[0])

    def mean(ids, source=verts):
        return [sum(source[i][d] for i in ids) / len(ids) for d in range(dims)]

    face_points = [mean(f) for f in faces]
    edges = {}
    for k, f in enumerate(faces):
        for i in range(len(f)):
            key = (min(f[i - 1], f[i]), max(f[i - 1], f[i]))
            edges.setdefault(key, []).append(k)
    out = [None] * n
    edge_index = {}
    edge_points = []
    for key, fs in edges.items():
        a, b = key
        if len(fs) == 2:
            q = [(verts[a][d] + verts[b][d] + face_points[fs[0]][d] + face_points[fs[1]][d]) / 4 for d in range(dims)]
        else:
            q = mean(key)
        edge_index[key] = n + len(faces) + len(edge_points)
        edge_points.append(q)
    around_faces = [[] for _ in range(n)]
    around_edges = [[] for _ in range(n)]
    for k, f in enumerate(faces):
        for i in f:
            around_faces[i].append(k)
    for key, fs in edges.items():
        for i in key:
            around_edges[i].append((key, len(fs)))
    for i in range(n):
        border = [key for key, count in around_edges[i] if count == 1]
        if border:
            ends = [key[0] + key[1] - i for key in border]
            out[i] = [0.75 * verts[i][d] + 0.125 * (verts[ends[0]][d] + verts[ends[-1]][d]) for d in range(dims)]
            continue
        m = len(around_faces[i])
        if m == 0:
            out[i] = verts[i]
            continue
        q = [sum(face_points[k][d] for k in around_faces[i]) / m for d in range(dims)]
        r = [sum((verts[key[0]][d] + verts[key[1]][d]) / 2 for key, _ in around_edges[i]) / len(around_edges[i]) for d in range(dims)]
        out[i] = [(q[d] + 2 * r[d] + (m - 3) * verts[i][d]) / m for d in range(dims)]
    points = out + face_points + edge_points
    quads = []
    for k, f in enumerate(faces):
        for i in range(len(f)):
            a, b, c = f[i - 1], f[i], f[(i + 1) % len(f)]
            quads.append([b, edge_index[(min(b, c), max(b, c))], n + k, edge_index[(min(a, b), max(a, b))]])
    return points, quads


def normals(verts, faces):
    out = [[0.0, 0.0, 0.0] for _ in verts]
    for f in faces:
        a, b, c, d = (verts[i] for i in f[:4]) if len(f) >= 4 else (verts[f[0]], verts[f[1]], verts[f[2]], verts[f[0]])
        u = [c[k] - a[k] for k in range(3)]
        v = [d[k] - b[k] for k in range(3)]
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        for i in f:
            for k in range(3):
                out[i][k] += n[k]
    for n in out:
        length = math.sqrt(sum(x * x for x in n)) or 1.0
        for k in range(3):
            n[k] /= length
    return out


def sphere(cx, cy, cz, r, rings=16, sides=24):
    verts, faces = [], []
    for i in range(rings + 1):
        a = math.pi * i / rings
        for j in range(sides):
            b = 2 * math.pi * j / sides
            verts.append([cx + r * math.sin(a) * math.cos(b), cy + r * math.sin(a) * math.sin(b), cz + r * math.cos(a), 0.0])
    for i in range(rings):
        for j in range(sides):
            k = lambda a, b: a * sides + b % sides
            faces.append([k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j + 1)])
    return verts, faces


def render(meshes, yaw, size=700, marks=None):
    """A gray picture, orthographic, with a soft light from the viewer."""
    scale = size / 0.275
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    image = Image.new('RGB', (size, size), (150, 155, 160))
    draw = ImageDraw.Draw(image)

    def view(q):
        return (q[0] * c - q[2] * s, q[1], q[0] * s + q[2] * c)

    polys = []
    for verts, faces, norm in meshes:
        pv = [view(q) for q in verts]
        nv = [view(q) for q in norm]
        for f in faces:
            nz = sum(nv[i][2] for i in f) / len(f)
            nx = sum(nv[i][0] for i in f) / len(f)
            ny = sum(nv[i][1] for i in f) / len(f)
            depth = sum(pv[i][2] for i in f) / len(f)
            if nz < -0.25:
                continue
            light = max(0.0, 0.22 * nx + 0.45 * ny + 0.86 * nz)
            tone = 0.20 + 0.66 * light + 0.10 * max(0.0, -nx * 0.6 + nz * 0.4)
            gray = int(255 * min(1.0, tone) * 0.86)
            lip = sum(verts[i][3] for i in f) / len(f)
            color = (gray, int(gray * (1 - 0.12 * lip)), int(gray * (1 - 0.12 * lip)))
            polys.append((depth, [(size / 2 + pv[i][0] * scale, size * 0.53 - (pv[i][1] - 1.70) * scale) for i in f], color))
    polys.sort(key=lambda t: t[0])
    for _, points, color in polys:
        draw.polygon(points, fill=color, outline=color)
    for name, q in (marks or {}).items():
        v = view(q)
        x, y = size / 2 + v[0] * scale, size * 0.53 - (v[1] - 1.70) * scale
        draw.ellipse([x - 3, y - 3, x + 3, y + 3], outline=(220, 30, 30), width=2)
    return image


# The landmark table (metres; y from the floor, z forward). Eye line 1.700, menton 1.5925, crown 1.826.
LANDMARKS = {
    'hairline': (0.0, 1.7765, 0.0792), 'glabella': (0.0, 1.7165, 0.0915), 'nasion': (0.0, 1.7035, 0.0862),
    'pronasale': (0.0, 1.6600, 0.1078), 'subnasale': (0.0, 1.6507, 0.0915), 'labrale sup': (0.0, 1.6372, 0.0936),
    'stomion': (0.0, 1.6312, 0.0885), 'labrale inf': (0.0, 1.6232, 0.0910), 'sublabiale': (0.0, 1.6170, 0.0860),
    'pogonion': (0.0, 1.6015, 0.0900), 'menton': (0.0, 1.5928, 0.0820),
    'brow': (0.030, 1.7215, 0.0915), 'endocanthion': (0.0168, 1.6988, 0.0752), 'exocanthion': (0.0462, 1.7010, 0.0712),
    'upper lid': (0.0312, 1.7057, 0.0802), 'lower lid': (0.0312, 1.6947, 0.0802), 'alare': (0.0165, 1.6585, 0.0892),
    'cupid': (0.0062, 1.6390, 0.0934), 'cheilion': (0.0250, 1.6330, 0.0802), 'gonion': (0.0560, 1.6235, 0.0215),
    'zygion': (0.0690, 1.6850, 0.0125), 'temple': (0.0655, 1.7195, 0.0478), 'euryon': (0.0752, 1.7390, -0.010),
    'ear top': (0.0740, 1.7170, -0.012), 'ear bottom': (0.0700, 1.6550, -0.004),
}


def smooth_mesh(levels):
    build()
    verts, faces = mirrored()
    faces, _ = orient(verts, faces)
    for _ in range(levels):
        verts, faces = subdivide(verts, faces)
    return verts, faces


def write_blood(path):
    V.clear()
    F.clear()
    build()
    verts, faces = mirrored()
    faces, _ = orient(verts, faces)
    relax(verts, faces, 14)
    lines = ['/// The control cage of the head in head space, the edge of each eyelid and the line of the',
             '/// brows. Generated by tools/face_cage.py: each point row is x, y, z, lip color, lid weight',
             '/// and nostril shade; a face is a count and its corners.',
             'namespace warrior', '',
             f'pub const CAGE_POINTS: [f32; {len(verts) * 6}] = [']
    for v in verts:
        q = head_space(v)
        lines.append(f'    {q[0]:.5f}, {q[1]:.5f}, {q[2]:.5f}, {v[3]:.2f}, {v[4]:.2f}, {v[5]:.2f},')
    lines.append(']')
    flat = []
    for f in faces:
        flat += [len(f)] + f
    lines += ['', f'pub const CAGE_FACES: [u32; {len(flat)}] = [']
    for i in range(0, len(flat), 20):
        lines.append('    ' + ', '.join(str(n) for n in flat[i:i + 20]) + ',')
    lines.append(']')
    # The inner edge of the lids of the left eye: inner corner, upper lid, outer corner, lower lid.
    for label, ring in (('LID_EDGE', 'e1'), ('LID_INNER', 'e0')):
        lines += ['', f'pub const {label}: [f32; 36] = [']
        for i in range(12):
            q = head_space(V[f'{ring}_{i}'])
            lines.append(f'    {q[0]:.5f}, {q[1]:.5f}, {q[2]:.5f},')
        lines.append(']')
    lines += ['', 'pub const BROW_LINE: [f32; 15] = [']
    for name in ('br1', 'br2', 'br3', 'br4', 'br5'):
        q = head_space(V[name])
        lines.append(f'    {q[0]:.5f}, {q[1]:.5f}, {q[2]:.5f},')
    lines.append(']')
    open(path, 'w', encoding='utf-8').write('\n'.join(lines) + '\n')


if __name__ == '__main__':
    out = sys.argv[1]
    levels = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2].isdigit() else 2
    build()
    verts, faces = mirrored()
    faces, opened = orient(verts, faces)
    relax(verts, faces, 14)
    cage = len(verts), len(faces)
    if '--tables' in sys.argv:
        fine = verts
        fine_faces = faces
        for _ in range(3):
            fine, fine_faces = subdivide(fine, fine_faces)
        for y in (1.56, 1.60, 1.625, 1.642, 1.658, 1.678, 1.70, 1.72, 1.736, 1.75, 1.765, 1.78, 1.795, 1.81, 1.82):
            band = [v for v in fine if abs(v[1] - y) < 0.0025]
            mid = [v for v in band if abs(v[0]) < 0.004]
            side = [abs(v[0]) for v in band if abs(v[2] + 0.008) < 0.012]
            print(f'({y}, {max(side or [0]):.4f}, {max(v[2] for v in mid) + 0.008:.4f}, {-0.008 - min(v[2] for v in mid):.4f}),')
    for _ in range(levels):
        verts, faces = subdivide(verts, faces)
    norm = normals(verts, faces)
    meshes = [(verts, faces, norm)]
    for side in (-1, 1):
        ev, ef = sphere(side * EX, EY, EZ, R)
        meshes.append((ev, ef, [[(q[0] - side * EX) / R, (q[1] - EY) / R, (q[2] - EZ) / R] for q in ev]))
    marks = LANDMARKS if '--marks' in sys.argv else None
    sheet = Image.new('RGB', (2100, 700))
    for i, yaw in enumerate((0, -40, -90)):
        sheet.paste(render(meshes, yaw, 700, marks), (i * 700, 0))
    sheet.save(out)
    worst = []
    for name, q in LANDMARKS.items():
        if name in ('ear top', 'ear bottom'):
            continue
        near = min(math.dist(q, v[:3]) for v in verts)
        worst.append((near * 1000, name))
    print('distance from the landmarks to the surface, mm:', ' '.join(f'{n} {d:.1f};' for d, n in sorted(worst, reverse=True)))
    print('cage', cage, 'open edges', opened, 'smooth faces', len(faces))
    if '--blood' in sys.argv:
        write_blood(sys.argv[sys.argv.index('--blood') + 1])

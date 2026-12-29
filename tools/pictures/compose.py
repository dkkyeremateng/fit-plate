"""Pictures put together from more than one frame, for moves the dataset doesn't have. Used by make.py.

Each function takes frames(source), which gives a source's frames as RGB arrays, and returns {number: array}.
An array with four channels is already cut out.
Positions are in dots of the source.
"""
import cv2
import numpy as np

PAPER = 253
BIG = 4  # shapes are drawn this much larger, then made smaller, so their edges are smooth


def light(rgb):
    return rgb.astype(np.float32).mean(axis=2)


def at(points):
    return np.int32(np.round((np.array(points, np.float32) + .5) * BIG))


def layer(shape, draw):
    """Draws in large with draw(grey, cover), and returns the picture and how much of each dot it covers."""
    grey, cover = np.zeros((shape[0] * BIG, shape[1] * BIG), np.uint8), np.zeros((shape[0] * BIG, shape[1] * BIG), np.uint8)
    draw(grey, cover)
    size = (shape[1], shape[0])
    share = cv2.resize(cover, size, interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    ink = cv2.resize((grey.astype(np.float32) * (cover / 255)), size, interpolation=cv2.INTER_AREA)
    return ink, share


def over(rgb, ink, share, where=None):
    share = share if where is None else share * where
    ink = ink if where is None else ink * where
    return np.clip(rgb * (1 - share[..., None]) + ink[..., None], 0, 255).astype(np.uint8)


def behind(back, front):
    """One cut-out figure behind another."""
    a, b = back[..., 3:] / 255., front[..., 3:] / 255.
    share = b + a * (1 - b)
    ink = (front[..., :3] * b + back[..., :3] * a * (1 - b)) / np.maximum(share, .001)
    return np.dstack([np.clip(ink, 0, 255), share * 255]).astype(np.uint8)


def move(picture, dx, dy):
    clear = (0,) * 4 if picture.shape[2] == 4 else (PAPER,) * 3
    return cv2.warpAffine(picture, np.float32([[1, 0, dx], [0, 1, dy]]), (picture.shape[1], picture.shape[0]), borderValue=clear)


def line(points, wide, grey):
    def draw(ink, cover):
        for target, value in ((ink, grey), (cover, 255)):
            cv2.polylines(target, [at(points)], False, value, int(wide * BIG), cv2.LINE_AA)
    return draw


def area(points, grey):
    def draw(ink, cover):
        for target, value in ((ink, grey), (cover, 255)):
            cv2.fillPoly(target, [at(points)], value, cv2.LINE_AA)
    return draw


def weights(rgb):
    """The dark, solid shapes: dumbbell heads and kettlebells, with a little of what is around them."""
    dark = ((light(rgb) < 130) & (rgb.max(axis=2).astype(int) - rgb.min(axis=2) < 25)).astype(np.uint8)
    dark[322:, :272] = 0  # shoes
    dark[:, :203] = 0     # shorts
    solid = cv2.morphologyEx(dark, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    near = cv2.dilate(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
    return solid, cv2.morphologyEx(near & (light(rgb) < 200) | solid, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))


def centres(solid, many, apart):
    """The middles of the round shapes, from left to right."""
    depth, found = cv2.distanceTransform(solid, cv2.DIST_L2, 5), []
    for _ in range(many):
        y, x = np.unravel_index(depth.argmax(), depth.shape)
        found.append((int(x), int(y)))
        cv2.circle(depth, (int(x), int(y)), apart, 0, -1)
    return sorted(found)


def chair_squat(frames):
    """The one-legged squat as far as the seat, with the chair from the sit to stand behind it."""
    from make import cut_out
    figure, seat = frames('pistol-squat'), frames('sit-to-stand')[7]
    seat = seat.copy()
    seat[:, 263:] = PAPER  # the person
    seat[:250, 200:] = PAPER
    chair = move(cut_out(seat, hole=30, narrow=True), -72, 4)
    return {k: behind(chair, cut_out(figure[k - 1], narrow=True)) for k in (1, 2, 3, 4, 12, 13, 14, 16)}


def knee_drive(frames):
    """A forward lunge back up to standing, and then the back knee up. The raised leg comes from the step up."""
    from make import cut_out
    lunge, step = frames('forward-lunge'), frames('step-up')[2]
    shoe = light(lunge[9])[342:374, 216:282]
    out = {}
    for k in (6, 7, 8, 10):  # the front foot stays where it is
        _, _, (x, y), _ = cv2.minMaxLoc(cv2.matchTemplate(light(lunge[k - 1])[318:384], shoe, cv2.TM_SQDIFF))
        out[k] = move(cut_out(lunge[k - 1], narrow=True, gaps=[(240, 235, 290, 350, 30)] if k == 10 else ()), 216 - x + 40, 342 - 318 - y)
    # Standing: the lunge's frame 10 without its back leg.
    stand = lunge[9].copy()
    gone = np.zeros(stand.shape[:2], np.uint8)
    front = [(275, 172), (274, 186), (270, 200), (270, 228), (266, 240), (263, 256), (261, 264), (253, 278), (252, 296), (246, 318), (246, 339), (252, 343), (262, 354), (270, 358)]
    cv2.fillPoly(gone, [np.int32([*front, (330, 358), (330, 172)])], 1)
    stand[gone > 0] = PAPER
    stand = over(stand, *layer(gone.shape, line([(273.5, 174), (273, 188), (269, 202), (268.5, 227)], 1.8, 50)))
    stand = cut_out(stand, narrow=True)
    # The raised leg goes behind it, a little darker, as the far leg is in the other frames.
    leg, mask = step.copy(), np.zeros(gone.shape, np.uint8)
    cv2.fillPoly(mask, [np.int32([(196, 176), (212, 159), (220, 153), (238, 151), (264, 154), (287, 163), (293, 178), (284, 226), (276, 244), (306, 262), (306, 272), (292, 277), (262, 278.4), (238, 280),
                                  (238, 250), (244, 244), (244, 208), (252, 194), (232, 205), (200, 206)])], 1)
    r, b = leg[..., 0].astype(int), leg[..., 2].astype(int)
    warm = (np.clip((r - b - 8) / 30, 0, 1) * np.clip((light(leg) - 95) / 25, 0, 1))[..., None]
    plain = np.where(leg[..., 1:2] > 150, np.minimum(r * .88, 218)[..., None], 205)
    leg = (leg * (1 - warm) + plain * warm)
    outline = np.clip((110 - light(leg)) / 30, 0, 1)[..., None]
    leg = leg * (1 - outline) + light(leg)[..., None] * outline
    inside = cv2.erode(mask, np.ones((5, 5), np.uint8))[..., None] > 0
    leg = np.where((leg > 120) & (leg < np.where(inside, 246, 234)), leg * .93, leg)
    leg = np.repeat(light(leg)[..., None], 3, axis=2)
    leg[mask == 0] = PAPER
    leg = over(leg.astype(np.uint8), *layer(gone.shape, line([(243, 277), (258, 277.3), (285, 275.8), (295, 274), (299.5, 270)], 2, 40)))
    leg = over(leg, *layer(gone.shape, line([(258.5, 191), (254, 200), (251, 210), (251.7, 222), (250.5, 240), (248.5, 252)], 1.6, 70)))
    leg = over(leg, *layer(gone.shape, line([(212, 200.7), (230, 199.8), (240, 197.5), (250, 192.8), (259, 189.5)], 1.6, 70)))
    out[17] = move(behind(move(cut_out(leg, narrow=True), 52, 12), stand), 40, 0)
    return out


def empty_hands(frames):
    """The row with two kettlebells, without them: {number: (picture, near bell, far bell, what is in front of the hands)}."""
    source, out = frames('kettlebell-bent-over-row'), {}
    for k in (1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 14, 16):
        rgb = source[k - 1]
        solid, gone = weights(rgb)
        solid[:, :240] = 0
        (nx, ny), (fx, fy) = centres(solid, 2, 24)
        handles = np.zeros(solid.shape, np.uint8)
        cv2.ellipse(handles, (nx - 4, ny - 30), (15, 17), 0, 0, 360, 1, -1)
        cv2.circle(handles, (fx + 6, fy - 28), 15, 1, -1)
        bells = np.zeros(solid.shape, np.uint8)
        for middle in ((nx, ny), (fx, fy)):
            cv2.circle(bells, middle, 34, 1, -1)
        gone = cv2.morphologyEx(gone & bells | (handles & (light(rgb) < 175)), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        # The legs keep almost still, so what a weight hid of them comes from the first frame, moved to where they are.
        _, _, (dx, dy), _ = cv2.minMaxLoc(cv2.matchTemplate(light(rgb)[312:, 122:236], light(source[0])[318:378, 128:230], cv2.TM_SQDIFF))
        legs, fill = move(source[0], dx - 6, dy - 6), np.full_like(rgb, PAPER)
        fill[150:, :262] = legs[150:, :262]
        base = np.where(gone[..., None] > 0, fill, rgb)
        rows = slice(ny - 2, min(ny + 38, 322))
        base[rows, nx - 34:262] = fill[rows, nx - 34:262]
        if k == 8:  # the belly behind the handle
            base = over(base, *layer(gone.shape, area([(235, 128), (243, 130), (247, 133), (238, 134.5), (233, 135.5)], 180)))
            base = over(base, *layer(gone.shape, area([(231, 137), (239, 135), (240, 150), (231, 150)], PAPER)))
            base = over(base, *layer(gone.shape, line([(229, 136.5), (237, 134.5), (246, 132.5)], 2.2, 40)))
        if k == 9:
            base[137:152, 235:243] = PAPER
        n, labels, stats, _ = cv2.connectedComponentsWithStats((light(base) < 244).astype(np.uint8))
        base[np.isin(labels, [i for i in range(1, n) if stats[i, 4] < 300])] = PAPER
        # The hands get a dark outline where a weight touched them.
        skin = ((gone == 0) & (light(rgb) < 243) & (light(rgb) > 120)).astype(np.uint8)
        skin = cv2.morphologyEx(skin, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        smooth = cv2.GaussianBlur(cv2.resize(gone * 255, None, fx=BIG, fy=BIG, interpolation=cv2.INTER_LINEAR), (0, 0), 1.3 * BIG)
        edges, _ = cv2.findContours((smooth > 127).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)

        def outline(ink, cover, edges=edges):
            cv2.drawContours(ink, edges, -1, 40, int(2.2 * BIG), cv2.LINE_AA)
            cv2.drawContours(cover, edges, -1, 255, int(2.2 * BIG), cv2.LINE_AA)
        hands = np.zeros(gone.shape, np.uint8)
        for middle in ((nx + 17, ny - 25), (fx - 9, fy - 27)):
            cv2.circle(hands, middle, 24, 1, -1)
        touch = cv2.dilate(skin & hands, np.ones((7, 7), np.uint8)).astype(np.float32)
        paper = light(fill) > 246
        base = over(base, *layer(gone.shape, outline), where=cv2.GaussianBlur(touch * ((gone == 0) | paper), (3, 3), 0))
        front = cv2.dilate(skin & hands, np.ones((3, 3), np.uint8)).astype(np.float32)
        out[k] = base, (nx, ny), (fx, fy), 1 - cv2.GaussianBlur(front, (3, 3), 0)
    return out


def cut_out_row(picture, near, far):
    from make import cut_out
    x, y = int(near[0] + far[0]) // 2, int(near[1] + far[1]) // 2  # between the hands
    return cut_out(picture, narrow=True, gaps=[(190, 110, 316, 338, 40, 12), (280, 140, 316, 300, 10, 7), (x - 4, y + 4, x + 26, y + 26, 10, 12)])


def kettlebell_row(frames):
    """The row with one kettlebell held in both hands."""
    out = {}
    for k, (base, (nx, ny), (fx, fy), behind_hands) in empty_hands(frames).items():
        near, far = (nx + 17, ny - 25), (fx - 9, fy - 27)
        x, y = (near[0] + far[0]) / 2, (near[1] + far[1]) / 2 + 42

        def bell(ink, cover):
            t = np.linspace(0, 1, 30)[:, None]
            ends = np.array([(x - 17, y - 20), (near[0] - 16, near[1] - 16), (far[0] + 18, far[1] - 16), (x + 17, y - 20)])
            handle = (1 - t) ** 3 * ends[0] + 3 * (1 - t) ** 2 * t * ends[1] + 3 * (1 - t) * t ** 2 * ends[2] + t ** 3 * ends[3]
            for wide, grey in ((10, 34), (6.5, 78)):
                line(handle, wide, grey)(ink, cover)
            cx, cy = at([(x, y)])[0].tolist()
            cv2.circle(cover, (cx, cy), 27 * BIG, 255, -1, cv2.LINE_AA)
            cv2.circle(ink, (cx, cy), 27 * BIG, 34, -1, cv2.LINE_AA)
            for i in range(12):
                cv2.circle(ink, (cx - i * 2, cy - i * 3), int((25 - i * 1.7) * BIG), 72 + i * 2, -1, cv2.LINE_AA)
        out[k] = cut_out_row(over(base, *layer(base.shape, bell), where=behind_hands), near, far)
    return out


def band_row(frames):
    """The row with a band from under the feet to each hand."""
    out = {}
    for k, (base, (nx, ny), (fx, fy), behind_hands) in empty_hands(frames).items():
        for hand, foot in (((fx - 9, fy - 24), (238, 354)), ((nx + 24, ny - 14), (178, 372))):
            for wide, grey in ((6.5, 34), (3.5, 92)):
                base = over(base, *layer(base.shape, line([hand, foot], wide, grey)), where=behind_hands)
        out[k] = cut_out_row(base, (nx + 17, ny - 25), (fx - 9, fy - 27))
    return out


# The soft shadow under the chest and arm, by frame, up to the figure's outline.
SHADE = {
    4: [(204, 153), (222, 144), (233, 136), (243, 122), (252, 117.5), (270, 116), (285, 112), (300, 112), (300, 145), (204, 170)],
    5: [(204, 155), (221, 145), (233, 137), (240, 127), (250, 123.5), (275, 122), (300, 118), (320, 112), (320, 140), (204, 175)],
    13: [(204, 152), (222, 145), (232, 139), (240, 133.5), (246, 144), (257, 155), (265, 158.5), (280, 157), (300, 151), (318, 141), (318, 170), (204, 175)],
    14: [(204, 152), (222, 145), (232, 137), (240, 131), (247, 140), (257, 147), (263, 149.5), (275, 148), (300, 133), (330, 130), (330, 165), (204, 175)],
    15: [(204, 152), (222, 144), (232, 135), (239, 127), (246, 133), (255, 139), (261, 141.5), (275, 139), (300, 125), (330, 118), (330, 165), (204, 175)],
}


def pull(frames):
    """Lying face down with the chest up, arms from overhead to elbows bent, without the shadow on the floor."""
    from make import cut_out
    source = frames('prone-y-t-w-raise')
    return {k: cut_out(over(source[k - 1], *layer(source[0].shape, area(shade, PAPER))), shadow=.85, hole=30, narrow=True) for k, shade in SHADE.items()}


def used(move):
    from make import MOVES
    _, go, back, _ = MOVES[move]
    return sorted({*go, *back})


def cleared(rgb, shape):
    return over(rgb, *layer(rgb.shape, area(shape, PAPER)))


def side_leg(frames):
    """Lifting one leg to the side, without the chair under the hand."""
    from make import cut_out
    chair = [(320, 194), (333, 194), (338, 197.5), (352, 198.5), (356, 196), (370, 196), (371, 188), (512, 188), (512, 384), (311, 384), (311, 255), (320, 255)]
    source = frames('standing-hip-abduction')
    return {k: cut_out(cleared(source[k - 1], chair)) for k in used('side_leg_raise')}


def doorway_row(frames):
    """Leaning back from the first post of the wall bars, which is left standing alone as a door frame."""
    from make import cut_out
    bars = [(386, 0), (512, 0), (512, 384), (436, 384), (432, 366), (430, 355), (415, 347.5), (402, 342), (394, 338), (391, 335.5), (386, 335)]
    source, out = frames('bodyweight-standing-row'), {}
    for k in used('doorway_row'):
        rgb = source[k - 1].copy()
        post = np.median(rgb[135:160, 374:386], axis=0).astype(np.uint8)  # the bars end in the middle of the post
        rgb[:104, 374:386] = rgb[130:316, 374:386] = post
        rgb[104:130, 379:386] = rgb[316:332, 379:386] = post[5:]
        out[k] = cut_out(cleared(rgb, bars), hole=60)
    return out


def on_wall(frames, move, source, wall, **options):
    """The wall is nearly as pale as the paper, so its shape is given."""
    from make import cut_out
    pictures, out = frames(source), {}
    _, inside = layer(pictures[0].shape, area(wall, 255))
    for k in used(move):
        cut = cut_out(pictures[k - 1], **options)
        colour = np.where(inside[..., None] > 0, pictures[k - 1], cut[..., :3])
        out[k] = np.dstack([colour, np.maximum(cut[..., 3], inside * 255)]).astype(np.uint8)
    return out


def wall_sit(frames):
    return on_wall(frames, 'wall_sit', 'wall-sit', [(177, 1), (232, 16), (232, 357), (177, 378)], hole=60, shadow=.1)


def wall_slide(frames):
    return on_wall(frames, 'wall_slide', 'wall-slide', [(127, 9), (133, 8), (358, 23.5), (358, 323.5), (133, 365), (127, 362)], shadow=.1)


def wide_squat(frames):
    """The paper has a frame, a pink glow and shadows, all as pale as the figure. They clear up to its dark outline."""
    from make import NONE, cut_out, parts
    pictures, square, out = frames('bodyweight-sumo-squat'), np.ones((3, 3), np.uint8), {}
    for k in used('wide_squat'):
        rgb = pictures[k - 1].copy()
        for edge in (rgb[:6], rgb[-6:], rgb[:, :6], rgb[:, -6:]):
            edge[:] = PAPER
        pale = (rgb.min(axis=2) > 190).astype(np.uint8)
        _, labels, _ = parts(cv2.erode(pale, square, borderValue=1))
        around = cv2.dilate((labels == labels[0, 0]).astype(np.uint8), square) & pale
        rgb[around > 0] = PAPER
        out[k] = cut_out(rgb, hole=NONE)
    return out


def shifted(points, dx, dy):
    return [(x + dx, y + dy) for x, y in points]


def ball_squat(frames):
    """The squat on a balance ball, without the ball. The feet hardly move, so their soles are given once."""
    from make import cut_out
    source, out = frames('bosu-ball-squat'), {}
    first = light(source[0])

    def drift(k, left, top, right, bottom):
        near = light(source[k - 1])[top - 8:bottom + 8, left - 8:right + 8]
        _, _, (x, y), _ = cv2.minMaxLoc(cv2.matchTemplate(near, first[top:bottom, left:right], cv2.TM_SQDIFF))
        return x - 8, y - 8
    front = [(212, 329.5), (215, 331.4), (218, 332.4), (221, 333), (225, 332), (229, 333.2), (233, 336.5), (238, 338.2), (243, 338.6), (248, 337.8), (254, 336), (260, 334.4), (261.6, 331.5),
             (260.8, 328), (258, 326.4), (253, 324.6), (249, 322), (246, 319.4), (243.4, 316.2)]
    for k in used('air_squat'):
        near, (far, down) = shifted(front, *drift(k, 210, 305, 265, 338)), drift(k, 255, 300, 305, 322)
        heel, lift = 253.2 + far, down / 3
        sole = shifted([(262, 318.6), (275, 319.6), (288, 321.4), (300, 323.4)], 0, lift)
        ball = [*near, (heel - 1, 316.2 + lift), (heel - .6, 319 + lift), *shifted(sole, 0, .8), (302, 324.4 + lift), (303.6, 322 + lift), (512, 322), (512, 384), (0, 384), (0, near[0][1])]
        rgb = cleared(source[k - 1], ball)
        rgb = over(rgb, *layer(rgb.shape, line([(max(heel, near[-1][0]), 318.2 + lift), *sole], 1.6, 45)))
        rgb = over(rgb, *layer(rgb.shape, line([near[-1], *near[-5:-1][::-1]], 1.6, 50)))
        rgb = over(rgb, *layer(rgb.shape, line(shifted(near[:-6], 0, -.9), 1.4, 50)))
        out[k] = cut_out(rgb, narrow=True, gaps=[(225, 230, 268, 319, 5, 10)])
    return out


# The band above the knees in the bridge, by frame: its edge towards the knee and towards the hip (top and bottom of the
# near leg), and the lines it hides: between the legs, along the top of the far leg and under the near leg.
KNEE_BAND = {
    1: ([(143.5, 170.5), (125, 198.5)], [(158.5, 185), (132.5, 212)], [(141, 168), (159.5, 185.5), (168, 195)], [(147, 164.4), (171.5, 187)], [(124.7, 199), (128.5, 208), (134, 216)]),
    11: ([(145, 162.5), (128, 194.5)], [(160.5, 174.5), (139, 206)], [(142.5, 161), (161, 174.7), (171, 182.3)], [(149, 157.2), (174, 175.2)], [(127.5, 196.5), (133, 203.5), (141, 211)]),
    3: ([(143, 161), (129, 194)], [(157.5, 168.5), (140.5, 203.5)], [(140.5, 160.4), (158.5, 169.4), (171, 176.4)], [(146, 157), (173, 169.6)], [(127.5, 195), (134, 201), (142.5, 208.5)]),
    10: ([(134, 151), (126.5, 188.5)], [(151, 156), (141.5, 195)], [(130.5, 150.4), (152, 156.3), (165, 161.8)], [(137.5, 146.5), (167, 156)], [(125.5, 189.3), (134, 194.3), (144, 199.6)]),
    4: ([(132.5, 151.5), (126, 189)], [(149.5, 154), (141, 194.5)], [(129.5, 150.8), (151.5, 154.6), (165, 158.5)], [(137, 147.6), (166, 153.5)], [(125, 190), (133, 193.8), (143.5, 198)]),
    6: ([(132.5, 146), (127.5, 183)], [(150, 148), (143, 188)], [(129.5, 145.2), (151.5, 148.5), (166, 151.2)], [(136, 141.4), (167, 146.6)], [(126, 184), (135, 187.8), (147, 191.8)]),
}


def onto_line(rgb, points):
    """Moves both ends of a line to the middle of the dark outline they are close to."""
    grey, points = light(rgb), np.array(points, np.float32)
    for end, near in ((0, 1), (-1, -2)):
        way = points[near] - points[end]
        side = np.array([-way[1], way[0]]) / np.linalg.norm(way)
        steps = np.arange(-2.5, 2.51, .25)
        at = (points[end] + steps[:, None] * side).astype(np.float32)
        dark = np.clip(120 - cv2.remap(grey, at[:, None, 0], at[:, None, 1], cv2.INTER_LINEAR)[:, 0], 0, None)
        if dark.sum() > 0:
            points[end] += side * (steps * dark).sum() / dark.sum()
    return points


def without_knee_band(rgb, frame):
    """The leg under the band goes on from one side of it to the other."""
    knee, hip, *lines = KNEE_BAND[frame]
    knee, hip = np.array(knee, np.float32), np.array(hip, np.float32)
    between, top, under = (onto_line(rgb, points) for points in lines)
    many, wide = 60, 24
    share = np.linspace(0, 1, many)[:, None]
    a, b = knee[0] * (1 - share) + knee[1] * share, hip[0] * (1 - share) + hip[1] * share
    along = (b - a) / np.linalg.norm(b - a, axis=1, keepdims=True)

    def colours(at):
        found = cv2.remap(rgb.astype(np.float32), at[:, None, 0].astype(np.float32), at[:, None, 1].astype(np.float32), cv2.INTER_LINEAR)[:, 0]
        return cv2.GaussianBlur(found[:, None], (1, 5), 0)[:, 0]
    near, far = colours(a - along * 5.5), colours(b + along * 3)
    near[:5], near[-8:], far[:5], far[-5:] = near[5], near[-9], far[5], far[-6]  # not the outlines
    step = np.linspace(0, 1, wide)[None, :, None]
    leg = near[:, None] * (1 - step) + far[:, None] * step
    a, b = a - along * 4.2, b + along * 2.2
    size = (rgb.shape[1], rgb.shape[0])
    turn = cv2.getPerspectiveTransform(np.float32([(0, 0), (wide - 1, 0), (wide - 1, many - 1), (0, many - 1)]), np.float32([a[0], b[0], b[-1], a[-1]]))
    leg = cv2.warpPerspective(leg.astype(np.float32), turn, size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    out = cleared(rgb, [*top, *(top[::-1] + np.float32([7, -9]))])
    out = over(out, *layer(rgb.shape, area([*top, *between[::-1]], 172)))
    _, inside = layer(rgb.shape, area([a[0], between[1], b[0], b[-1], *under[::-1], a[-1]], 255))
    out = np.clip(out * (1 - inside[..., None]) + leg * inside[..., None], 0, 255).astype(np.uint8)
    for edge in (a, b):  # the two joins
        _, near = layer(rgb.shape, line(edge[8:-8], 5, 255))
        near = cv2.GaussianBlur(near, (0, 0), 1)[..., None]
        out = (out * (1 - near) + cv2.GaussianBlur(out, (0, 0), 1.8) * near).astype(np.uint8)
    for points in (top, between, under):
        out = over(out, *layer(rgb.shape, line(points, 2, 32)))
    return out


# The far hand, which is as white as the paper.
FAR_HAND = {
    10: [(248, 292), (262, 283), (282.5, 282.5), (295, 294), (296, 297.5), (248, 298)],
    4: [(250, 293), (262, 285), (275, 283.5), (291.8, 284), (300, 296), (300.5, 298.5), (250, 299)],
    6: [(247, 290), (262, 281), (285, 276.5), (296.8, 277), (304.3, 289), (311, 293.8), (285, 295), (247, 293)],
}


def bridge(frames):
    """The hip bridge with a band above the knees, without the band."""
    from make import NONE, cut_out
    source, out = frames('band-glute-bridge'), {}
    for k in used('hip_bridge'):
        rgb = without_knee_band(source[k - 1], k)
        out[k] = cut_out(cleared(rgb, FAR_HAND[k]) if k in FAR_HAND else rgb, shadow=.3, hole=NONE, narrow=True)
    return out


# The front of each thigh in the march, by frame: the leg that stands and the one that lifts.
THIGHS = {
    1: ([(246, 176), (256, 180), (261, 196), (261, 212), (259, 226), (255, 237), (251, 240), (247, 234), (244, 238), (240, 232), (238, 218), (238, 200), (241, 184)],
        [(281, 178), (287, 186), (291, 200), (294, 214), (294.5, 228), (292, 238), (288, 234), (284, 238), (279, 230), (275, 216), (272, 202), (274, 188)]),
    6: ([(246, 176), (256, 180), (261, 196), (261, 212), (259, 226), (255, 237), (251, 240), (247, 234), (244, 238), (240, 232), (238, 218), (238, 200), (241, 184)],
        [(283, 178), (290, 186), (299, 200), (305, 214), (307, 227), (304, 236), (300, 231), (296, 235), (289, 226), (281, 212), (275, 198), (276, 186)]),
    3: ([(241, 206), (252, 209), (262, 214), (262, 226), (258, 238), (253, 241), (249, 235), (245, 239), (240, 230), (238, 216)],
        [(254, 180), (266, 176.5), (280, 179.5), (294, 187.5), (306, 197.5), (309, 203), (303, 204), (300, 209), (288, 206), (274, 199), (262, 191)]),
    4: ([(244, 192), (255, 192), (262, 199), (262, 214), (260, 228), (256, 238), (251, 241), (247, 235), (244, 239), (240, 230), (238, 214), (239, 200)],
        [(277, 172), (281, 163), (290, 155.5), (302, 149.5), (314, 147), (320, 150), (314, 154), (313, 159), (302, 164), (290, 171), (281, 177)]),
}


def smooth(points, many=12):
    """A soft shape through the points (Catmull-Rom)."""
    p, t = np.array(points, np.float32), np.linspace(0, 1, many, endpoint=False)[:, None]
    a, b, c, d = np.roll(p, 1, 0), p, np.roll(p, -1, 0), np.roll(p, -2, 0)
    return np.concatenate([.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t ** 2 + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3) for i in range(len(p))])


def red_thighs(rgb, frame):
    """Marks the front of both thighs in red, like the dataset does in its other pictures."""
    out = rgb.astype(np.float32)
    for shape in THIGHS[frame]:
        shape = smooth(shape)
        _, inside = layer(rgb.shape, area(shape, 255))
        deep = cv2.GaussianBlur(np.clip(cv2.distanceTransform((inside > .5).astype(np.uint8), cv2.DIST_L2, 5) / 7, 0, 1), (0, 0), 1.2)
        # Lines along the muscle, from its top to its end.
        middle, ways = shape.mean(axis=0), np.linalg.eigh(np.cov(shape.T))[1]  # the last way is the longest
        ys, xs = np.mgrid[:rgb.shape[0], :rgb.shape[1]].astype(np.float32)
        across = (xs - middle[0]) * ways[0, 0] + (ys - middle[1]) * ways[1, 0]
        fibres = 1 - .05 * np.exp(-((np.mod(across + 4, 8) - 4) / 1) ** 2)
        red = np.stack([np.full(rgb.shape[:2], c, np.float32) for c in (217, 74, 64)], axis=2) * ((.88 + .12 * deep) * fibres)[..., None]
        lines = np.clip((light(rgb) - 40) / 45, 0, 1)  # the outlines stay
        out = out * (1 - inside[..., None]) + (red * lines[..., None] + out * (1 - lines[..., None])) * inside[..., None]
    return np.clip(out, 0, 255).astype(np.uint8)

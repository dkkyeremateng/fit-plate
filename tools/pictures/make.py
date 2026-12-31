"""Makes the exercise pictures in web/static/moves from the Open Exercises Dataset.

python3 -m venv /tmp/pictures && /tmp/pictures/bin/pip install opencv-python-headless pillow
/tmp/pictures/bin/python tools/pictures/make.py [WORK_FOLDER]

It downloads each animation once, picks its frames, removes the background and writes one sheet per exercise,
a small still for lists, and web/app/src/figures/picture-list.ts. File names carry a fingerprint, so a phone keeps a
picture until that picture changes.
"""
import hashlib, io, json, os, sys, urllib.request
import cv2
import numpy as np
from PIL import Image

HOME = 'https://laurentwu.github.io/open-exercises-dataset/media/'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'web', 'static')
WORK = sys.argv[1] if len(sys.argv) > 1 else '/tmp/fitplate-pictures'
COLS = 4


def run(a, b):
    return list(range(a, b + 1))


# move: (source, frames from the start to the hardest point, frames back to the start, options)
# hole: smallest gap between limbs to clear, in dots (NONE: the figure has white parts that look like gaps).
# shadow: the source draws a soft shadow on the floor, which goes too (how much of the figure's height to look in,
# from the floor).
# floor: the shadow is a darker grey, and the figure has a dark outline to stop at (the darkest grey to clear).
# shade: where to look for that grey (left, top, right, bottom); the last rows if left out.
# faint: the outline is missing in places, so pale skin meets the paper there.
# line: the source draws a line along the floor. band: the source has a band round the feet (see without_band).
# narrow: False keeps thin white parts that are open to the outside. closed: 0 keeps white areas with an outline all
# round (see closed_gaps). solid: boxes with white parts of the figure, such as soles, that both should leave.
# gaps: clear these as well: left, top, right and bottom of a box, the smallest gap to clear in it, and how close to
# the paper's white it must be (14 if left out).
# middle: the body's middle, for a move that is turned round for the other side while standing.
# other: frames for the other side, for sources that show both.
# made: the function in compose.py that puts the frames together.
NONE = 10 ** 9
MOVES = {
    'goblet_squat': ('dumbbell-goblet-squat', [1, 2, 3, 4, 6, 8], [9, 10, 11, 12, 13, 16], {}),
    'floor_press': ('dumbbell-floor-press', [1, 2, 3, 4, 6, 8], [8, 9, 10, 11, 12, 14, 16], {}),
    'single_arm_row': ('dumbbell-single-arm-row', [1, 2, 3, 4, 5], [5, 6, 7, 8, 9, 10, 11, 13], {}),
    'plank': ('plank', [8], [8], {'shadow': .3, 'line': True}),
    'dead_bug': ('dead-bug', [8, 9, 10, 11, 12], [12, 13, 14, 15], {}),
    'rdl': ('dumbbell-romanian-deadlift', run(1, 8), run(9, 15), {'hole': 90}),
    'ohp': ('dumbbell-shoulder-press', [1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 13], {'hole': 90}),
    'reverse_lunge': ('dumbbell-reverse-lunge', run(1, 6), [6, 7, 16, 8, 9], {}),
    'bird_dog': ('bird-dog', run(1, 5), run(5, 8), {}),
    'box_squat': ('dumbbell-box-squat', run(1, 8), [9, 10, 12, 13, 14, 15], {}),
    'glute_bridge': ('dumbbell-glute-bridge', [1, 3, 4, 5, 6, 7, 8], [9, 10, 11, 12, 13, 16], {'hole': NONE, 'shadow': .3, 'floor': 100, 'shade': [(371, 268, 398, 300), (352, 290, 380, 330), (330, 312, 352, 335)]}),
    'raised_push_up': ('incline-push-up', run(1, 8), run(9, 15), {}),
    'two_arm_row': ('dumbbell-bent-over-row', [1, 2, 3, 4, 6, 7, 8], run(9, 16), {'gaps': [(280, 160, 318, 252, 40, 14)]}),
    'lateral_raise': ('dumbbell-lateral-raise', run(1, 8), run(9, 16), {'hole': 90}),
    'split_squat': ('dumbbell-split-squat', run(1, 7), run(9, 13), {}),
    'air_squat': ('bosu-ball-squat', run(1, 8), run(9, 14), {'made': 'ball_squat'}),
    'push_up': ('push-up', run(1, 7), run(9, 15), {'hole': 150, 'shadow': .3, 'solid': [(15, 245, 50, 330)]}),
    'hip_bridge': ('band-glute-bridge', [1, 11, 3, 10, 4, 6], [6, 4, 10, 3, 11, 1], {'made': 'bridge'}),
    'step_back_lunge': ('reverse-lunge', run(1, 5), run(5, 8), {}),
    'back_raise': ('superman', run(1, 8), [9, 10, 11, 12, 13, 16], {'hole': NONE, 'shadow': .3, 'solid': [(10, 140, 75, 275)], 'floor': 90, 'shade': [(150, 250, 330, 290)]}),
    'band_press': ('band-shoulder-press', [1, 3, 4, 5, 6, 7], [8, 9, 10, 11, 12, 16], {'gaps': [(246, 212, 264, 236, 8, 22), (160, 105, 180, 146, 8, 8), (305, 345, 325, 364, 8, 14), (174, 345, 196, 364, 8, 14)]}),
    'band_rdl': ('band-stiff-leg-deadlift', run(1, 8), run(9, 15), {'gaps': [(250, 238, 262, 352, 8, 14), (262, 250, 276, 352, 8, 14)]}),
    'band_pull_apart': ('band-pull-apart', run(1, 8), run(9, 16), {'gaps': [(50, 118, 214, 178, 15, 8), (286, 118, 450, 178, 15, 8), (195, 98, 232, 116, 8, 4), (288, 98, 325, 116, 8, 4)]}),
    'kb_squat': ('kettlebell-goblet-squat', run(1, 7), run(9, 14), {}),
    'kb_deadlift': ('kettlebell-deadlift', [9, 10, 11, 12, 13, 5], run(5, 8), {}),
    'kb_swing': ('kettlebell-swing', [5, 6, 7, 8], run(9, 13), {}),
    'dead_hang': ('dead-hang', [6], [6], {'hole': 30}),
    'pull_up': ('pull-up', [1, 3, 4, 5, 6, 7, 8], run(9, 15), {'gaps': [(244, 150, 272, 310, 30, 8)]}),
    'knee_raise': ('hanging-knee-raise', [1, 3, 4, 5, 6, 7, 8], run(9, 16), {}),
    'front_squat': ('dumbbell-front-squat', run(1, 7), run(9, 13), {}),
    'single_leg_rdl': ('dumbbell-single-leg-deadlift', [1, 3, 4, 5, 6, 7, 8], run(9, 15), {'hole': NONE}),
    'single_leg_bridge': ('single-leg-glute-bridge', run(1, 6), run(9, 14), {}),
    'bulgarian_split_squat': ('dumbbell-bulgarian-split-squat', run(1, 8), run(9, 15), {'gaps': [(148, 244, 186, 268, 15, 8)]}),
    'close_push_up': ('close-grip-push-up', run(1, 8), run(9, 14), {'hole': NONE}),
    # The dumbbell leaves the source picture above frame 5.
    'single_arm_press': ('dumbbell-single-arm-shoulder-press', [1, 2, 3, 4, 5], [5, 10, 11, 12, 13, 15], {}),
    'feet_raised_push_up': ('decline-push-up', run(1, 6), [6, 7, 8, 10, 11, 12, 13], {'floor': 110, 'shade': [(404, 285, 470, 330)]}),
    'pike_push_up': ('pike-push-up', run(1, 8), run(9, 15), {}),
    'gorilla_row': ('kettlebell-gorilla-row', run(1, 4), run(4, 7), {}),
    'renegade_row': ('dumbbell-renegade-row', run(1, 4), run(4, 7), {}),
    'plank_tap': ('plank-shoulder-tap', run(1, 4), run(4, 7), {'hole': 600, 'solid': [(12, 270, 58, 335)]}),
    'leg_lower': ('lying-leg-raise', run(9, 15), [15, 3, 4, 5, 6, 7, 8], {}),
    'hollow_hold': ('hollow-body-hold', [8], [8], {'hole': NONE, 'shadow': .3, 'floor': 100, 'shade': [(150, 298, 325, 330)]}),
    'arm_circles': ('arm-circle', run(1, 16), [1], {}),
    'march': ('band-hip-flexor-march', [1, 6, 3, 4], [4, 3, 6, 1], {'band': True, 'narrow': False, 'closed': 0, 'middle': 265, 'gaps': [(200, 50, 296, 222, 12), (200, 222, 285, 240, 12)]}),
    'hip_hinge': ('standing-toe-touch-stretch', [1, 2, 3, 4], [12, 13, 14, 16], {'gaps': [(185, 262, 262, 362, 150)]}),
    'superman_pull': ('prone-y-t-w-raise', [4, 5, 13, 14, 15], [15, 14, 13, 5, 4], {'made': 'pull'}),
    'chair_single_squat': ('pistol-squat', [1, 2, 3, 4], [12, 13, 14, 16], {'made': 'chair_squat'}),
    'lunge_knee_drive': ('forward-lunge', [6, 7, 8, 10, 17], [17, 10, 8, 7, 6], {'made': 'knee_drive'}),
    'kb_row': ('kettlebell-bent-over-row', [1, 2, 3, 4, 5, 6, 8], [9, 10, 11, 12, 14, 16], {'made': 'kettlebell_row'}),
    'band_row': ('kettlebell-bent-over-row', [1, 2, 3, 4, 5, 6, 8], [9, 10, 11, 12, 14, 16], {'made': 'band_row'}),
    # No equipment.
    'wall_sit': ('wall-sit', [6], [6], {'made': 'wall_sit'}),
    'wide_squat': ('bodyweight-sumo-squat', run(1, 7), run(9, 14), {'made': 'wide_squat'}),
    'single_leg_reach': ('bodyweight-single-leg-deadlift', run(1, 6), run(8, 14), {}),
    'bridge_march': ('glute-bridge-march', [5, 6, 7], [7, 6, 8], {'hole': 60, 'shadow': .3, 'closed': 0, 'other': ([10, 13, 12], [12, 13, 14])}),
    'still_lunge': ('split-squat', run(1, 6), run(8, 13), {'hole': NONE}),
    'side_lunge': ('lateral-lunge', run(1, 5), run(5, 8), {'other': (run(9, 13), run(13, 16))}),
    'cossack_squat': ('cossack-squat', run(1, 4), run(4, 8), {'hole': NONE, 'other': (run(9, 12), run(12, 16))}),
    'side_leg_raise': ('standing-hip-abduction', run(1, 8), run(9, 15), {'made': 'side_leg'}),
    'calf_raise': ('bodyweight-standing-calf-raise', [1, 2, 3, 5, 7, 8], run(9, 14), {'solid': [(226, 328, 256, 364)]}),
    'wall_push_up': ('wall-push-up', run(1, 7), run(8, 14), {'hole': 60}),
    'knee_push_up': ('kneeling-push-up', run(1, 7), run(8, 14), {}),
    'floor_dip': ('floor-triceps-dip', run(1, 7), run(8, 14), {'shadow': .15, 'line': True}),
    'archer_push_up': ('archer-push-up', run(2, 7), run(7, 11), {'solid': [(150, 150, 242, 262)]}),
    'doorway_row': ('bodyweight-standing-row', run(1, 7), run(8, 15), {'made': 'doorway_row'}),
    'wall_slide': ('wall-slide', run(1, 5), run(8, 12), {'made': 'wall_slide'}),
    'elbow_press': ('supine-elbow-press', run(1, 8), run(9, 15), {'shadow': .3, 'line': True, 'floor': 110, 'shade': [(225, 305, 290, 335)]}),
    'y_raise': ('prone-y-raise', run(1, 7), run(8, 14), {'floor': 110, 'shade': [(30, 195, 300, 384), (300, 225, 384, 384)]}),
    'knee_side_plank': ('kneeling-side-plank', run(1, 6), run(8, 14), {'floor': 60, 'faint': True}),
    'side_plank': ('side-plank', run(1, 4), run(5, 8), {'narrow': False, 'shadow': .2, 'floor': 115, 'shade': [(0, 300, 416, 384), (440, 322, 500, 384)], 'gaps': [(92, 286, 135, 300, 8, 8), (161, 256, 182, 270, 8, 8)]}),
    'mountain_climber': ('mountain-climber', [1, 2, 3, 4], [5, 6, 7, 8], {'hole': NONE, 'other': (run(8, 12), run(13, 16))}),
    'bicycle_crunch': ('bicycle-crunch', run(1, 5), run(5, 8), {'other': (run(9, 12), run(12, 16))}),
    # The cool-down. The figure eases into each stretch and stays there.
    'quad_stretch': ('standing-quad-stretch', [1, 2, 3, 4, 5, 6, 8], [8, 6, 5, 4, 3, 2, 1], {'hole': 60}),
    'hamstring_stretch': ('standing-hamstring-stretch', [1, 2, 3, 4, 5, 6, 8], [8, 6, 5, 4, 3, 2, 1], {'hole': 60}),
    'glute_stretch': ('seated-figure-four-stretch', [4, 5, 6, 7, 8], [8, 7, 6, 5, 4], {'gaps': [(206, 330, 234, 366, 3, 60), (255, 135, 335, 212, 20, 6), (262, 240, 300, 345, 15, 6)]}),
    'chest_stretch': ('standing-chest-stretch', [1, 2, 3, 5, 6, 7, 8], [8, 7, 6, 5, 3, 2, 1], {'hole': 60}),
    'back_stretch': ('upper-back-stretch', [1, 2, 3, 4, 6, 7, 8], [8, 7, 6, 4, 3, 2, 1], {'hole': 60, 'gaps': [(238, 262, 266, 356, 20, 5)]}),
    'shoulder_stretch': ('cross-body-shoulder-stretch', [1, 2, 3, 4, 5], [5, 4, 3, 2, 1], {'hole': 60, 'shadow': .15, 'solid': [(305, 120, 360, 212)], 'gaps': [(206, 130, 230, 215, 12, 5), (284, 130, 308, 172, 12, 5)]}),
    'triceps_stretch': ('overhead-triceps-stretch', [1, 2, 3, 4, 5], [5, 4, 3, 2, 1], {'hole': 60, 'gaps': [(208, 120, 232, 225, 20, 5), (286, 120, 308, 225, 20, 5), (220, 0, 300, 85, 20, 5), (240, 205, 276, 250, 20, 5)]}),
}
SAME = {'pause_squat': 'air_squat', 'standing_hinge': 'hip_hinge', 'standing_march': 'march'}  # moves that share a sheet


def frames(source):
    path = os.path.join(WORK, source + '.gif')
    if not os.path.exists(path):
        os.makedirs(WORK, exist_ok=True)
        with urllib.request.urlopen(HOME + source + '.gif', timeout=60) as r, open(path, 'wb') as f:
            f.write(r.read())
    gif, out = Image.open(path), []
    for i in range(gif.n_frames):
        gif.seek(i)
        out.append(np.asarray(gif.convert('RGB')))
    return out


def parts(mask):
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=4)
    return n, labels, stats[:, 4]


def floor_line(alpha):
    """Thin marks along the floor that touch no part of the figure above them."""
    solid = alpha > .04
    floor = np.where((alpha > .5).sum(axis=1) > 3)[0][-1]
    found = np.zeros_like(solid)
    for x in np.where(solid[floor - 24:].any(axis=0))[0]:
        rows = np.where(solid[floor - 24:, x])[0]
        if rows[0] >= 8:
            found[floor - 24:, x] = True
    return found


# Where the band covers a shoe in the march: the shoe's shape, its dark outline and the white of its sole, by frame.
FRONT = [(245, 340), (247, 345), (250, 350), (253, 355.5)]
STANDING = ([(222, 350), (226, 334), (240, 332), (245, 334), *FRONT, (264, 367), (262, 371), (250, 373), (238, 369), (231, 361), (221, 358)], [FRONT], [[(224, 356), (231, 360)]])
SHOES = {
    1: ([(272, 338), (270, 346), (272, 350), (280, 350), (290, 353), (302, 342), (296, 330), (285, 326), (274, 328)],
        [[(273, 339), (270, 345), (272, 350), (281, 350.5)], [(296, 334), (302, 342)]], [[(272.5, 347.5), (281, 348.5)]]),
    6: ([(277, 336), (280, 326), (297, 324), (304, 342), (304, 350), (292, 352), (286, 347)], [[(277, 337), (285, 346)], [(299, 332), (304, 341)]], [[(280, 337), (287, 344)]]),
    3: ([(284, 299), (284, 284), (299, 282), (303, 297), (306, 304), (296, 308), (289, 306)], [[(284.5, 299.5), (290, 306)], [(299.5, 289.5), (303, 296.5)]], [[(287, 299.5), (291, 303.5)]]),
    4: ([(305, 248), (305, 232), (319, 228), (325, 242), (328, 248), (318, 255), (311, 253)], [[(305, 248.2), (312, 252.5)], [(319.5, 235), (324.5, 242)]], [[(307, 246.5), (313, 250)]]),
}


def without_band(rgb, frame):
    """Takes the band and the wrong colours out of the march, and repairs the shoes under the band."""
    from compose import red_thighs
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    n, labels, size = parts(b - r > 10)
    band = cv2.dilate(np.isin(labels, [i for i in range(1, n) if size[i] > 25]).astype(np.uint8), np.ones((5, 5), np.uint8))
    big, at = 4, lambda points: np.int32(np.round((np.array(points) + .5) * 4))
    under = np.full((rgb.shape[0] * big, rgb.shape[1] * big), 253, np.uint8)
    for shape, dark, sole in (STANDING, SHOES[frame]):
        cv2.fillPoly(under, [at(shape)], 176)
        cv2.polylines(under, [at(p) for p in sole], False, 240, 10, cv2.LINE_AA)
        cv2.polylines(under, [at(p) for p in dark], False, 45, 7, cv2.LINE_AA)
    under = cv2.resize(under, (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_AREA)
    out = np.where(band[..., None] > 0, under[..., None], rgb).astype(np.float32)
    # The red is on the leg that stands, so all colours but the belly's go. On the shorts they turn dark, and on skin light.
    rows = np.arange(rgb.shape[0])[:, None]
    warm = np.clip((r - b - 12) / 40, 0, 1)
    belly = np.zeros(rgb.shape[:2], np.uint8)
    cv2.fillPoly(belly, [np.int32([(256, 104), (290, 104), (288, 150), (282, 166), (270, 171), (262, 166)])], 1)
    warm[(belly > 0) & (g > 90) & (r > 190)] = 0
    plain = np.where(g > 100, np.minimum(r * .8, 204), np.where(rows > 168, 102, 190))
    out = out * (1 - warm[..., None]) + (plain * warm)[..., None]
    if frame == 6:  # the leg shows through the shorts
        shorts = np.zeros(rgb.shape[:2], np.uint8)
        cv2.fillPoly(shorts, [np.int32([(236, 209), (238, 182), (248, 170), (257, 170), (262, 209)])], 1)
        out[(shorts > 0) & (out.mean(axis=2) > 108)] = 102
    return red_thighs(np.clip(out, 0, 255).astype(np.uint8), frame)


def closed_gaps(rgb, light, spread, paper, clear, rim, solid):
    """White areas with a dark outline all round, such as between an arm and the body. The soles of the shoes are white
    too, but they are at the figure's edge: rim is how much of an area's outline may be close to the cleared paper."""
    dark = cv2.erode(rgb.max(axis=2), np.ones((7, 7), np.uint8)) < 125
    outside = cv2.dilate(clear, np.ones((13, 13), np.uint8)) > 0
    white = ((light > paper - 14) & (spread < 14) & (clear == 0)).astype(np.uint8)
    for left, top, right, bottom in solid:
        white[top:bottom, left:right] = 0
    deep, found = cv2.distanceTransform(white, cv2.DIST_L2, 5), np.zeros_like(white)
    n, labels, size = parts(white)
    for i in (i for i in range(1, n) if size[i] >= 40):
        area = labels == i
        edge = (cv2.dilate(area.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & ~area
        if deep[area].max() >= 2 and (light[area] > paper - 6).mean() > .4 and dark[edge].mean() >= .75 and outside[edge].mean() <= rim:
            found[area] = 1
    return found


def cut_out(rgb, hole=250, shadow=0, line=False, narrow=True, floor=0, shade=(), faint=False, closed=.25, solid=(), gaps=()):
    """Clears the paper around the figure and in the gaps between limbs, and keeps white parts of the figure."""
    light, spread = rgb.astype(np.float32).mean(axis=2), rgb.max(axis=2).astype(int) - rgb.min(axis=2)
    border = np.concatenate([light[0], light[:, 0], light[:, -1]])
    paper = float(np.median(border))
    near = ((cv2.GaussianBlur(light, (3, 3), 0) > paper - 9) & (spread < 12)).astype(np.uint8)
    square = np.ones((5, 5), np.uint8)
    n, labels, size = parts(cv2.erode(near, square, borderValue=1))
    keep = (set(labels[0]) | set(labels[:, 0]) | set(labels[:, -1]) | set(labels[-1]) | {i for i in range(1, n) if size[i] > hole}) - {0}
    clear = cv2.dilate(np.isin(labels, list(keep)).astype(np.uint8), square) & near
    if shadow:
        # Spreads from the cleared paper through anything pale, up to the figure's dark outline.
        pale = cv2.erode(((light > paper - 45) & (spread < 14)).astype(np.uint8), square, borderValue=1)
        rows = np.where((clear == 0).sum(axis=1) > 3)[0]
        pale[:int(rows[-1] - (rows[-1] - rows[0]) * shadow)] = 0  # shadows are only on the floor
        pale |= clear
        _, labels, _ = parts(pale)
        clear = clear | cv2.dilate(np.isin(labels, list(set(labels[clear > 0]) - {0})).astype(np.uint8), square) & (light > paper - 60)
    if narrow:
        open_to = (light > paper - 12) & (spread < 12)
        for left, top, right, bottom in solid:
            open_to[top:bottom, left:right] = False
        _, labels, _ = parts(open_to | (clear > 0))
        clear = np.isin(labels, list(set(labels[clear > 0]) - {0})).astype(np.uint8)
    if floor:
        grey, near = (light > floor) & (spread < 16), np.zeros_like(clear, bool)
        for left, top, right, bottom in shade or [(0, np.where((clear == 0).sum(axis=1) > 3)[0][-1] - 26, None, None)]:
            near[top:bottom, left:right] = True
        _, labels, _ = parts(grey & near | (clear > 0))
        clear = np.isin(labels, list(set(labels[clear > 0]) - {0})).astype(np.uint8)
    if closed:
        clear |= closed_gaps(rgb, light, spread, paper, clear, closed, solid)
    for left, top, right, bottom, smallest, *close in gaps:
        n, labels, size = parts((light > paper - (close[0] if close else 14)) & (spread < 14))
        found = np.isin(labels, [i for i in range(1, n) if size[i] > smallest])
        clear[top:bottom, left:right] |= found[top:bottom, left:right]
    clear[:3][light[:3] > 200] = 1  # some frames have a thin line along the top
    clear[-3:][light[-3:] > 200] = 1
    n, labels, size = parts(1 - clear)
    clear = ~np.isin(labels, [i for i in range(1, n) if size[i] > 400])
    around = np.ones((3, 3), np.uint8)
    edge = cv2.dilate(clear.astype(np.uint8), around).astype(bool) & ~clear
    edge |= cv2.dilate((edge & (light > paper - 70) & (spread < 20)).astype(np.uint8), around).astype(bool) & ~clear
    alpha = np.where(clear, 0, 1.0)
    dark = 130
    if faint:  # measured against the darkest dot close by, which is the outline where there is one
        dark = np.clip(paper - 2 - cv2.erode(light, np.ones((5, 5), np.uint8)), 20, 130)
    alpha = np.where(edge, np.clip((paper - 2 - light) / dark, 0, 1), alpha)
    colour = rgb.astype(np.float32)
    if line:
        alpha[floor_line(alpha)] = 0
    share = np.maximum(alpha, .05)[..., None]
    colour = np.where(edge[..., None], np.clip((colour - (1 - share) * paper) / share, 0, 255), colour)
    return np.dstack([colour, alpha * 255]).astype(np.uint8)


def save(image, quality, move, kind=''):
    out = io.BytesIO()
    image.save(out, 'WEBP', quality=quality, alpha_quality=90, method=6)
    name = f'{move}{kind}.{hashlib.sha256(out.getvalue()).hexdigest()[:8]}.webp'
    with open(os.path.join(ROOT, 'moves', name), 'wb') as f:
        f.write(out.getvalue())
    return name


def main():
    import compose
    os.makedirs(os.path.join(ROOT, 'moves'), exist_ok=True)
    for old in os.listdir(os.path.join(ROOT, 'moves')):
        if old.endswith('.webp'):
            os.remove(os.path.join(ROOT, 'moves', old))
    listed = {}
    for move, (source, go, back, options) in MOVES.items():
        other = options.pop('other', ([], []))
        all_frames, used = frames(source), sorted(set(go + back + other[0] + other[1]))
        if options.pop('band', False):
            for k in used:
                all_frames[k - 1] = without_band(all_frames[k - 1], k)
        middle, made = options.pop('middle', 0), options.pop('made', '')
        cut = getattr(compose, made)(frames) if made else {k: cut_out(all_frames[k - 1], **options) for k in used}
        ys, xs = np.where(np.max([c[..., 3] for c in cut.values()], axis=0) > 40)
        x, y, right, bottom = max(xs.min() - 2, 0), max(ys.min() - 2, 0), xs.max() + 3, ys.max() + 3
        if middle:
            half = max(middle - x, right - middle)
            x, right = middle - half, middle + half
        cut = {k: c[y:bottom, x:right] for k, c in cut.items()}
        h, w = cut[used[0]].shape[:2]
        sheet = np.zeros((h * -(-len(used) // COLS), w * min(COLS, len(used)), 4), np.uint8)
        for i, k in enumerate(used):
            sheet[i // COLS * h:(i // COLS + 1) * h, i % COLS * w:(i % COLS + 1) * w] = cut[k]
        still = Image.fromarray(cut[go[len(go) // 2] if move == 'arm_circles' else go[-1]])
        still.thumbnail((150, 150), Image.LANCZOS)
        listed[move] = {'sheet': save(Image.fromarray(sheet), 78, move), 'still': save(still, 80, move, '-still'), 'w': int(w), 'h': int(h),
                        'go': [used.index(k) for k in go], 'back': [used.index(k) for k in back]}
        if other[0]:
            listed[move]['other'] = {'go': [used.index(k) for k in other[0]], 'back': [used.index(k) for k in other[1]]}
    for move, other in SAME.items():
        listed[move] = listed[other]
    lines = ',\n'.join(f'  {move}: {json.dumps(p)}' for move, p in listed.items())
    with open(os.path.join(ROOT, '..', 'app', 'src', 'figures', 'picture-list.ts'), 'w', encoding='utf8') as f:
        f.write('// Written by tools/pictures/make.py. go: frames from the start to the hardest point. back: frames back to the start.\n'
                'export const PICTURES: Record<string, { sheet: string; still: string; w: number; h: number; go: number[]; back: number[]; other?: { go: number[]; back: number[] } }> = '
                f'{{\n{lines}\n}};\n')


if __name__ == '__main__':
    main()

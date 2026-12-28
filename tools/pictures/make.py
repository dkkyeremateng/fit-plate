"""Makes the exercise pictures in web/static/moves from the Open Exercises Dataset.

python3 -m venv /tmp/pictures && /tmp/pictures/bin/pip install opencv-python-headless pillow
/tmp/pictures/bin/python tools/pictures/make.py [WORK_FOLDER]

It downloads each animation once, picks its frames, removes the background and writes one sheet per exercise,
a small still for lists, and web/static/js/picture-list.js. File names carry a fingerprint, so a phone keeps a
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
# no_colour: the source colours the wrong muscles. hole: smallest gap between limbs to clear, in dots (NONE: the figure
# has white parts that look like gaps). shadow: the source draws a soft shadow on the floor, which goes too.
# line: the source draws a line along the floor.
NONE = 10 ** 9
MOVES = {
    'goblet_squat': ('dumbbell-goblet-squat', [1, 2, 3, 4, 6, 8], [9, 10, 11, 12, 13, 16], {}),
    'floor_press': ('dumbbell-floor-press', [1, 2, 3, 4, 6, 8], [8, 9, 10, 11, 12, 14, 16], {}),
    'single_arm_row': ('dumbbell-single-arm-row', [1, 2, 3, 4, 5], [5, 6, 7, 8, 9, 10, 11, 13], {}),
    'plank': ('plank', [8], [8], {'shadow': True, 'line': True}),
    'dead_bug': ('dead-bug', [8, 9, 10, 11, 12], [12, 13, 14, 15], {}),
    'rdl': ('dumbbell-romanian-deadlift', run(1, 8), run(9, 15), {'hole': 90}),
    'ohp': ('dumbbell-shoulder-press', [1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 13], {'hole': 90}),
    'reverse_lunge': ('dumbbell-reverse-lunge', run(1, 6), [6, 7, 16, 8, 9], {}),
    'bird_dog': ('bird-dog', run(1, 5), run(5, 8), {}),
    'box_squat': ('dumbbell-box-squat', run(1, 8), [9, 10, 12, 13, 14, 15], {}),
    'glute_bridge': ('dumbbell-glute-bridge', [1, 3, 4, 5, 6, 7, 8], [9, 10, 11, 12, 13, 16], {'hole': NONE, 'shadow': True}),
    'raised_push_up': ('incline-push-up', run(1, 8), run(9, 15), {}),
    'two_arm_row': ('dumbbell-bent-over-row', [1, 2, 3, 4, 6, 7, 8], run(9, 16), {}),
    'lateral_raise': ('dumbbell-lateral-raise', run(1, 8), run(9, 16), {'hole': 90}),
    'split_squat': ('dumbbell-split-squat', run(1, 7), run(9, 13), {}),
    'air_squat': ('bodyweight-squat', run(1, 7), run(9, 14), {'no_colour': True}),
    'push_up': ('push-up', run(1, 7), run(9, 15), {'hole': 150, 'shadow': True}),
    'hip_bridge': ('glute-bridge', run(1, 8), run(9, 13), {'no_colour': True}),
    'step_back_lunge': ('reverse-lunge', run(1, 5), run(5, 8), {}),
    'back_raise': ('superman', run(1, 8), [9, 10, 11, 12, 13, 16], {'hole': NONE, 'shadow': True}),
    'band_press': ('band-shoulder-press', [1, 3, 4, 5, 6, 7], [8, 9, 10, 11, 12, 16], {}),
    'band_rdl': ('band-stiff-leg-deadlift', run(1, 8), run(9, 15), {}),
    'band_pull_apart': ('band-pull-apart', run(1, 8), run(9, 16), {}),
    'kb_squat': ('kettlebell-goblet-squat', run(1, 7), run(9, 14), {}),
    'kb_deadlift': ('kettlebell-deadlift', [9, 10, 11, 12, 13, 5], run(5, 8), {}),
    'kb_swing': ('kettlebell-swing', [5, 6, 7, 8], run(9, 13), {}),
    'dead_hang': ('dead-hang', [6], [6], {'hole': 30}),
    'pull_up': ('pull-up', [1, 3, 4, 5, 6, 7, 8], run(9, 15), {}),
    'knee_raise': ('hanging-knee-raise', [1, 3, 4, 5, 6, 7, 8], run(9, 16), {}),
    'front_squat': ('dumbbell-front-squat', run(1, 7), run(9, 13), {}),
    'single_leg_rdl': ('dumbbell-single-leg-deadlift', [1, 3, 4, 5, 6, 7, 8], run(9, 15), {'hole': NONE}),
    'single_leg_bridge': ('single-leg-glute-bridge', run(1, 6), run(9, 14), {}),
    'bulgarian_split_squat': ('dumbbell-bulgarian-split-squat', run(1, 8), run(9, 15), {}),
    'close_push_up': ('close-grip-push-up', run(1, 8), run(9, 14), {'hole': NONE}),
    # The dumbbell leaves the source picture above frame 5.
    'single_arm_press': ('dumbbell-single-arm-shoulder-press', [1, 2, 3, 4, 5], [5, 10, 11, 12, 13, 15], {}),
    'feet_raised_push_up': ('decline-push-up', run(1, 6), [6, 7, 8, 10, 11, 12, 13], {}),
    'pike_push_up': ('pike-push-up', run(1, 8), run(9, 15), {}),
    'gorilla_row': ('kettlebell-gorilla-row', run(1, 4), run(4, 7), {}),
    'renegade_row': ('dumbbell-renegade-row', run(1, 4), run(4, 7), {}),
    'plank_tap': ('plank-shoulder-tap', run(1, 4), run(4, 7), {'hole': 600}),
    'leg_lower': ('lying-leg-raise', run(9, 15), [15, 3, 4, 5, 6, 7, 8], {}),
    'hollow_hold': ('hollow-body-hold', [8], [8], {'hole': NONE, 'shadow': True}),
    'arm_circles': ('arm-circle', run(1, 16), [1], {}),
}
SAME = {'pause_squat': 'air_squat'}  # moves that share a sheet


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


def cut_out(rgb, hole=250, no_colour=False, shadow=False, line=False):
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
        pale[:int(rows[-1] - (rows[-1] - rows[0]) * .3)] = 0  # shadows are only on the floor
        pale |= clear
        _, labels, _ = parts(pale)
        clear = clear | cv2.dilate(np.isin(labels, list(set(labels[clear > 0]) - {0})).astype(np.uint8), square) & (light > paper - 60)
    clear[:3][light[:3] > 200] = 1  # some frames have a thin line along the top
    clear[-3:][light[-3:] > 200] = 1
    n, labels, size = parts(1 - clear)
    clear = ~np.isin(labels, [i for i in range(1, n) if size[i] > 400])
    around = np.ones((3, 3), np.uint8)
    edge = cv2.dilate(clear.astype(np.uint8), around).astype(bool) & ~clear
    edge |= cv2.dilate((edge & (light > paper - 70) & (spread < 20)).astype(np.uint8), around).astype(bool) & ~clear
    alpha = np.where(clear, 0, 1.0)
    alpha = np.where(edge, np.clip((paper - 2 - light) / 130, 0, 1), alpha)
    colour = rgb.astype(np.float32)
    if no_colour:
        # The colours are darker than the skin around them, so this lifts them to about the same grey.
        warm = np.clip((spread - 12) / 40, 0, 1)[..., None]
        colour = np.repeat((light[..., None] * (1 - warm) + np.clip(rgb.max(axis=2) * .93, 0, 230)[..., None] * warm), 3, axis=2)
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
    os.makedirs(os.path.join(ROOT, 'moves'), exist_ok=True)
    for old in os.listdir(os.path.join(ROOT, 'moves')):
        if old.endswith('.webp'):
            os.remove(os.path.join(ROOT, 'moves', old))
    listed = {}
    for move, (source, go, back, options) in MOVES.items():
        all_frames, used = frames(source), sorted(set(go + back))
        cut = {k: cut_out(all_frames[k - 1], **options) for k in used}
        ys, xs = np.where(np.max([c[..., 3] for c in cut.values()], axis=0) > 40)
        x, y, right, bottom = max(xs.min() - 2, 0), max(ys.min() - 2, 0), xs.max() + 3, ys.max() + 3
        cut = {k: c[y:bottom, x:right] for k, c in cut.items()}
        h, w = cut[used[0]].shape[:2]
        sheet = np.zeros((h * -(-len(used) // COLS), w * min(COLS, len(used)), 4), np.uint8)
        for i, k in enumerate(used):
            sheet[i // COLS * h:(i // COLS + 1) * h, i % COLS * w:(i % COLS + 1) * w] = cut[k]
        still = Image.fromarray(cut[go[len(go) // 2] if move == 'arm_circles' else go[-1]])
        still.thumbnail((150, 150), Image.LANCZOS)
        listed[move] = {'sheet': save(Image.fromarray(sheet), 78, move), 'still': save(still, 80, move, '-still'), 'w': int(w), 'h': int(h),
                        'go': [used.index(k) for k in go], 'back': [used.index(k) for k in back]}
    for move, other in SAME.items():
        listed[move] = listed[other]
    lines = ',\n'.join(f'  {move}: {json.dumps(p)}' for move, p in listed.items())
    with open(os.path.join(ROOT, 'js', 'picture-list.js'), 'w', encoding='utf8') as f:
        f.write('// Written by tools/pictures/make.py. go: frames from the start to the hardest point. back: frames back to the start.\n'
                f'export const PICTURES = {{\n{lines}\n}};\n')


if __name__ == '__main__':
    main()

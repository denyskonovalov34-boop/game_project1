"""Поверхні: колір (з вплетеною тінню щілин) у webp; нормаль + шорсткість в одному jpg (RG нормаль, B шорсткість)."""
from ph import *
import cv2, numpy as np
# ім'я: (скан, розмір, поворот на 90°, насиченість, яскравість)
S = {
  'asphalt': ('asphalt_02', 1024, 0, .8, 1), 'mud': ('brown_mud_03', 1024, 0, .9, 1),
  'grass': ('sparse_grass', 1024, 0, .55, 1.5), 'leaves': ('forest_leaves_02', 1024, 0, .6, .9),
  'wall': ('painted_plaster_wall', 1024, 0, .4, 1),
  'plaster': ('cracked_concrete_wall', 2048, 0, .75, 1), 'brick': ('red_brick_plaster_patch_02', 2048, 0, .85, 1),
  'paper': ('decrepit_wallpaper', 1024, 0, 1, 1), 'planks': ('old_planks_02', 1024, 0, .9, 1.15),
  'paint': ('blue_painted_planks', 1024, 1, .35, 1.2), 'slate': ('asbestos_sheet_02', 1024, 0, .8, 1),
  'concrete': ('dirty_concrete', 1024, 0, .8, 1), 'metal': ('rusty_metal_04', 1024, 0, .9, 1),
  'enamel': ('green_metal_rust', 1024, 0, .6, 1.3), 'bark': ('bark_brown_02', 1024, 0, .45, .9),
  'sack': ('hessian_230', 512, 0, .8, 1), 'floor': ('old_wooden_floor_01', 1024, 0, .7, .8),
}
def one(kv):
    n, (i, sz, rot, sat, br) = kv
    res = '2k' if sz > 1024 else '1k'
    rd = lambda k: cv2.resize(cv2.imread(tex(i, k, res)), (sz, sz), interpolation=cv2.INTER_AREA)
    c, a, nr, ro = rd('Diffuse').astype('f4'), rd('AO')[..., :1].astype('f4') / 255, rd('nor_gl'), rd('Rough')[..., 0]
    g = c.mean(2, keepdims=True)
    c = np.clip((g + (c - g) * sat) * br * (.35 + .65 * a), 0, 255).astype('u1')
    nx, ny = nr[..., 2], nr[..., 1]
    if rot:  # картинку повертаємо, тож і нормаль повертаємо разом із нею
        c, ro = cv2.rotate(c, 0), cv2.rotate(ro, 0)
        nx, ny = cv2.rotate(ny, 0), 255 - cv2.rotate(nx, 0)
    cv2.imwrite(f'{OUT}/{n}.webp', c, [cv2.IMWRITE_WEBP_QUALITY, 84])
    cv2.imwrite(f'{OUT}/{n}-n.jpg', np.dstack([ro, ny, nx]), [cv2.IMWRITE_JPEG_QUALITY, 88, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
    return n, i, c.mean((0, 1))[::-1].round(), round(float(ro.mean()) / 255, 2)
with cf.ThreadPoolExecutor(4) as ex:
    for r in ex.map(one, S.items()): print(*r)

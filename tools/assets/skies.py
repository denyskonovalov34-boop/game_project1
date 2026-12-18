"""Небо: верхня половина фотографій Poly Haven, стиснута в jpg як x = c/(c+k). Найсвітліше місце посередині кадру."""
from ph import *
import cv2, numpy as np
for name, i in (('sky-night', 'table_mountain_2_puresky'), ('sky-dawn', 'belfast_sunset_puresky')):
    a = cv2.imread(get(files(i)['hdri']['4k']['hdr']['url'], f'{RAW}/{i}/4k.hdr'), cv2.IMREAD_UNCHANGED)
    H, W = a.shape[:2]; a = a[:H // 2 + 8]
    s = cv2.resize(a.mean(2), (256, 64), interpolation=cv2.INTER_AREA); x = int(np.argmax(s.max(0)) / 256 * W)
    a = np.roll(a, W // 2 - x, 1)[:H // 2]
    k = float(np.median(a)) * 2
    e = np.clip((a / (a + k)) ** (1 / 2.2), 0, 1)
    e = cv2.resize(e, (4096, 1024), interpolation=cv2.INTER_AREA)
    cv2.imwrite(f'{OUT}/{name}.jpg', (e * 255 + np.random.rand(*e.shape) - .5).clip(0, 255).astype('u1'), [cv2.IMWRITE_JPEG_QUALITY, 90])
    print(name, i, 'k', round(k, 3), 'mean', (a.mean((0, 1)) / k)[::-1].round(2), 'lift', int(np.argmax(s.max(1)) / 64 * 90))

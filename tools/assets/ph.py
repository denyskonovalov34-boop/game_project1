"""Спільне для збирання матеріалів: завантаження з Poly Haven (CC0) у тимчасову теку."""
import json, os, urllib.request, concurrent.futures as cf
HEAD = {'User-Agent': 'udosvita-game/0.2'}
RAW = os.environ.get('ASSETS_RAW', '/tmp/assets/raw')
OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'a'))
os.makedirs(RAW, exist_ok=True); os.makedirs(OUT, exist_ok=True)

def get(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        data = urllib.request.urlopen(urllib.request.Request(url, headers=HEAD), timeout=180).read()
        open(path, 'wb').write(data)
    return path

def files(i):
    return json.load(open(get('https://api.polyhaven.com/files/' + i, f'{RAW}/{i}/files.json')))

def tex(i, kind='Diffuse', res='2k', fmt='jpg'):
    f = files(i)
    if kind not in f: kind = next(k for k in f if k.lower() == kind.lower())
    return get(f[kind][res][fmt]['url'], f'{RAW}/{i}/{kind}_{res}.{fmt}')

def gltf(i, res='1k'):
    g = files(i)['gltf'][res]['gltf']
    base = f'{RAW}/{i}/gltf_{res}/'
    p = get(g['url'], base + g['url'].split('/')[-1])
    for k, v in g['include'].items(): get(v['url'], base + k)
    return p

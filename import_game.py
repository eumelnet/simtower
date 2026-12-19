"""Read KWAJ-compressed Windows 3.x SimTower resources without executing any EXE."""
import ctypes as ct
import base64
import io
import json
import os
from pathlib import Path
import struct
import sys
import tempfile
from PIL import Image

ROOT = Path(__file__).resolve().parent


def unpack(source):
    if (source / 'TEMP').is_dir():
        source = source / 'TEMP'
    lib = ct.CDLL('libmspack.so.0')
    # libmspack's public mskwaj_decompressor vtable: open, close, extract, decompress.
    decompress = ct.CFUNCTYPE(ct.c_int, ct.c_void_p, ct.c_char_p, ct.c_char_p)
    class Decoder(ct.Structure):
        _fields_ = [('open', ct.c_void_p), ('close', ct.c_void_p), ('extract', ct.c_void_p), ('decompress', decompress)]
    lib.mspack_create_kwaj_decompressor.restype = ct.POINTER(Decoder)
    decoder = lib.mspack_create_kwaj_decompressor(None)
    if not decoder:
        raise RuntimeError('KWAJ-Decoder fehlt')
    result = bytearray()
    try:
        with tempfile.TemporaryDirectory() as tmp:
            for n in (1, 2):
                path = source / f'SIMTOWER.E{n}_'
                target = Path(tmp) / str(n)
                error = decoder.contents.decompress(decoder, os.fsencode(path), os.fsencode(target))
                if error:
                    raise ValueError(f'{path}: KWAJ-Fehler {error}')
                result.extend(target.read_bytes())
                print(path.name, target.stat().st_size, 'Bytes')
    finally:
        lib.mspack_destroy_kwaj_decompressor(decoder)
    return bytes(result)


def resources(data):
    ne, = struct.unpack_from('<I', data, 60)
    if data[:2] != b'MZ' or data[ne:ne+2] != b'NE':
        raise ValueError('Keine Windows-NE-Datei')
    pos = ne + struct.unpack_from('<H', data, ne+0x24)[0]
    shift, = struct.unpack_from('<H', data, pos)
    pos += 2
    result = {}
    while True:
        kind, count = struct.unpack_from('<HH', data, pos)
        if kind == 0:
            return result
        pos += 8
        group = result.setdefault(kind, {})
        for _ in range(count):
            offset, length, _, key = struct.unpack_from('<4H', data, pos)
            pos += 12
            start, end = offset << shift, (offset + length) << shift
            if end > len(data):
                raise ValueError(f'Ressource {kind:x}/{key:x} unvollständig: {end}/{len(data)}')
            group[key] = data[start:end]


def export(groups):
    result = {'images': {}, 'sounds': {}}
    for key, raw in groups[0x8002].items():
        if not (0x82bc <= key <= 0x8fa8 or key == 0x8100):
            continue
        image = Image.open(io.BytesIO(raw), formats=['DIB']).convert('RGBA')
        if key in (0x8968, 0x89a8, 0x8aa8, 0x8ae8, 0x83e9, 0x83ea, 0x8389, 0x82bc):
            mask = {0x8389: (138,212,255), 0x82bc: (230,230,230)}.get(key, (255,255,255))
            pixels = image.get_flattened_data() if hasattr(image, 'get_flattened_data') else image.getdata()
            image.putdata([(*p[:3], 0) if p[:3] == mask else p for p in pixels])
        stream = io.BytesIO()
        image.save(stream, 'PNG')
        result['images'][f'{key:x}'] = 'data:image/png;base64,' + base64.b64encode(stream.getvalue()).decode()
    # SimTower stores its lobby strips as sequential 8x36 indexed tiles.
    raw = groups[0xff02][0x89e8]
    pal = groups[0xff03][0x83e8]
    strip = Image.new('P', (len(raw)//288*8, 36))
    strip.putpalette(bytes(pal[i+j] for i in range(0,2048,8) for j in (2,4,6)))
    for n in range(strip.width//8):
        strip.paste(Image.frombytes('P', (8,36), raw[288*n:288*(n+1)]), (n*8,0))
    stream = io.BytesIO()
    strip.save(stream,'PNG')
    result['images']['lobby'] = 'data:image/png;base64,' + base64.b64encode(stream.getvalue()).decode()
    for key in [0x9b58,0x9b59,0x9b5a,0x9b5b,0xa710,0xa71d,0x85a8,0x8628,0x8569,0x8568]:
        sound = groups[0xff0a][key]
        if sound[:4] != b'RIFF':
            raise ValueError('WAV fehlt')
        size = struct.unpack_from('<I', sound, 4)[0]+8
        result['sounds'][f'{key:x}'] = 'data:audio/wav;base64,' + base64.b64encode(sound[:size]).decode()
    target = ROOT / 'data' / 'simtower.json'
    target.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile('w', dir=target.parent, delete=False) as tmp:
        json.dump(result, tmp, separators=(',', ':'))
    os.chmod(tmp.name, 0o644)
    os.replace(tmp.name, target)
    print(target, len(result['images']), 'Grafiken,', len(result['sounds']), 'Sounds')


if __name__ == '__main__':
    export(resources(unpack(Path(sys.argv[1] if len(sys.argv)>1 else '/mnt/d/GAMES/SIMTOWER'))))

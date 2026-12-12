"""Optional offline narration build. Requires sherpa-onnx, numpy, soundfile and ffmpeg.

Run from the repo root. The model and re-usable WAV clips stay outside this site.
See README.md for package versions and model attribution.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess

import numpy as np
import sherpa_onnx
import soundfile as sf


parser = argparse.ArgumentParser()
parser.add_argument('--model', type=Path, required=True)
parser.add_argument('--cache', type=Path, required=True)
opts = parser.parse_args()
cache, model = opts.cache, opts.model
cache.mkdir(exist_ok=True, parents=True)
out = Path('vis/audio')
out.mkdir(exist_ok=True, parents=True)
source = json.loads(Path('scripts/narration.json').read_text(encoding='utf8'))
tts = None
sr = 24_000


def engine():
    global tts
    if tts is None:
        kokoro = sherpa_onnx.OfflineTtsKokoroModelConfig(
            model=str(model / 'model.onnx'),
            lexicon=str(model / 'lexicon-zh.txt'),
            voices=str(model / 'voices.bin'),
            tokens=str(model / 'tokens.txt'))
        conf = sherpa_onnx.OfflineTtsConfig(
            model=sherpa_onnx.OfflineTtsModelConfig(kokoro=kokoro, num_threads=3))
        assert conf.validate()
        tts = sherpa_onnx.OfflineTts(conf)
    return tts


def speak(text, name):
    salt = 'kokoro-v1.1-sid3-1.00:' + text
    stem = name + '-' + sha256(salt.encode('utf8')).hexdigest()[:10]
    filename = cache / (stem + '.wav')
    if not filename.is_file():
        clip = engine().generate(text, sid=3, speed=1.0)
        assert clip.sample_rate == sr, clip.sample_rate
        samples = np.array(clip.samples)
        live = np.flatnonzero(np.abs(samples) > .004)
        assert len(live) > 3000, text
        samples = samples[max(0, live[0]-2300):live[-1]+4200]
        ramp = np.linspace(0, 1, 240)
        samples[:240] *= ramp
        samples[-240:] *= ramp[::-1]
        samples *= min(.88 / np.max(np.abs(samples)),
                       .102 / np.sqrt((samples**2).mean()))
        sf.write(filename, samples, sr)
        filename.with_suffix('.txt').write_text(text, encoding='utf8')
    samples, rate = sf.read(filename)
    assert rate == sr
    return samples


def generate(episode, scenes):
    audio, steps = [], []
    elapsed = 0

    def push(samples):
        nonlocal elapsed
        audio.append(samples)
        elapsed += len(samples)

    def stamp():
        return round(elapsed / sr, 4)

    for i, scene in enumerate(scenes):
        start = stamp()
        lines = []
        for j, (value, text, *phonetic) in enumerate(scene):
            line = speak(phonetic[0] if phonetic else text,
                         f'{episode}-{i+1:02d}-{j+1:02d}')
            print(episode, i+1, j+1, round(len(line)/sr, 2), text, flush=True)
            lines.append([stamp(), value, text])
            push(np.zeros(round(sr * (.44 if j == 0 else .16))))
            push(line)
            push(np.zeros(round(sr * (.8 if j == len(scene)-1 else .2))))
        steps.append(dict(start=start, stop=stamp(), lines=lines))

    filename = out / (episode + '.mp3')
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error',
                    '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', 'pipe:0',
                    '-c:a', 'libmp3lame', '-b:a', '72k', '-ar', '24000',
                    '-metadata', 'title=' + episode, '-y', str(filename)],
                   input=np.concatenate(audio).astype('<f4').tobytes(), check=True)
    return steps


tracks = {k: generate(k, v) for k, v in source.items()}
(out / 'timing.js').write_text(
    '// Generated from the measured audio clips by scripts/narrate.py\n'
    'export const tracks=' + json.dumps(tracks, ensure_ascii=False, indent=2) + '\n',
    encoding='utf8')

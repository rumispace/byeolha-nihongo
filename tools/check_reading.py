#!/usr/bin/env python3
"""음성이 한자를 표시된 읽기대로 읽는지 검사한다.

    python3 tools/check_reading.py items.json 임시폴더

같은 말을 가나로도 읽혀서 두 소리를 견준다(멜 스펙트럼 + 시간 맞춤). 거리가 먼 것이 잘못 읽었을 후보다.
"""
import asyncio, hashlib, json, subprocess, sys
from pathlib import Path
import edge_tts, numpy as np

ROOT = Path(__file__).resolve().parent.parent
items = [i for i in json.loads(Path(sys.argv[1]).read_text()) if i['jp'] != i['kana'] and i['say'] == i['jp']]
TMP = Path(sys.argv[2]); TMP.mkdir(exist_ok=True)
name = lambda t: hashlib.sha1(t.encode()).hexdigest()[:10] + '.mp3'
SR, N, HOP = 16000, 512, 160
mel = lambda f: 2595 * np.log10(1 + f / 700)
E = 700 * (10 ** (np.linspace(mel(80), mel(7000), 34) / 2595) - 1)
F = np.fft.rfftfreq(N, 1 / SR)
FB = np.array([np.clip(np.minimum((F - a) / (b - a), (c - F) / (c - b)), 0, None) for a, b, c in zip(E, E[1:], E[2:])])
DCT = np.cos(np.pi / 32 * np.outer(np.arange(1, 14), np.arange(32) + .5))


def feat(p):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, np.float32)
    fr = np.lib.stride_tricks.sliding_window_view(x, N)[::HOP] * np.hanning(N)
    e = (fr ** 2).sum(1); fr = fr[e > e.max() * 1e-3]                 # 쉬는 부분은 뺀다
    c = np.log(np.abs(np.fft.rfft(fr)) ** 2 @ FB.T + 1e-6) @ DCT.T
    return (c - c.mean(0)) / (c.std(0) + 1e-6)


def dtw(a, b):
    d = np.sqrt(((a[:, None] - b[None]) ** 2).sum(2)); n, m = d.shape
    D = np.full((n + 1, m + 1), np.inf); D[0, 0] = 0
    for i in range(1, n + 1):
        row = np.minimum(D[i - 1, :-1], D[i - 1, 1:]) + d[i - 1]
        for j in range(1, m + 1): D[i, j] = min(row[j - 1], D[i, j - 1] + d[i - 1, j - 1])
    return D[n, m] / (n + m)


async def main():
    sem = asyncio.Semaphore(8)
    async def one(t):
        p = TMP / name(t)
        if p.exists() and p.stat().st_size > 500: return
        async with sem:
            for _ in range(3):                      # 가끔 연결이 끊기거나 멈춘다
                try: return await asyncio.wait_for(edge_tts.Communicate(t, 'ja-JP-NanamiNeural', rate='-8%').save(str(p)), 12)
                except Exception: p.unlink(missing_ok=True)
    await asyncio.gather(*(one(i['kana'].replace(' ', '')) for i in items))
asyncio.run(main())
out = []
for i in items:
    if not (TMP / name(i['kana'].replace(' ', ''))).exists(): print('검사 못 함', i['jp']); continue
    a, b = feat(ROOT / 'audio' / name(i['jp'])), feat(TMP / name(i['kana'].replace(' ', '')))
    out.append((dtw(a, b), len(a) / len(b), i['jp'], i['kana']))
v = np.array([o[0] for o in out]); print(f'{len(out)}개, 거리 가운데값 {np.median(v):.2f}')
for o in sorted(out, reverse=True)[:45]: print(f'{o[0]:.2f} 길이비 {o[1]:.2f}  {o[2]}  ({o[3]})')

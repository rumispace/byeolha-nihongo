#!/usr/bin/env python3
"""효과음 만들기: 실제 마림바·글로켄슈필·트라이앵글 녹음으로 짧은 가락을 연주한다.

    /usr/bin/python3 tools/make_sfx.py <악기 녹음 폴더>

녹음: VSCO 2 Community Edition (CC0, github.com/sgossner/VSCO-2-CE) 의 Percussion 폴더.
전자음(사인파)은 쓰지 않는다. 사용자가 '기계음 같다'고 한 이유가 그것이었다(2026-12-29).
"""
import subprocess, sys
from pathlib import Path
import numpy as np

SRC = Path(sys.argv[1]); OUT = Path(__file__).resolve().parent.parent / 'sfx'; SR = 44100
SEMI = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
midi = lambda n: 12 * (int(n[-1]) + 1) + SEMI[n[0]] + (1 if '#' in n else 0)


def load(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(SRC / name), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)
    i = int(np.argmax(np.abs(x) > np.abs(x).max() * .06))         # 치는 순간부터
    x = x[max(0, i - 60):]
    return x / np.abs(x).max()


MAR = {n: load(f'Marimba_hit_Outrigger_{n}_loud_01.wav') for n in ('F3', 'C4', 'G4', 'B4', 'F5', 'C6')}
GLO = {n: load(f'glock_medium_{n}.wav') for n in ('G4', 'C5', 'G5', 'C6', 'G6', 'C7')}
# 두 악기 모두 이름보다 한 옥타브 높게 난다. 글로켄은 조금 높게 조율돼 있어(실측) 마림바에 맞춰 내린다
TUNE = {'G4': 1.0045, 'C5': 1.0068, 'G5': 1.0069, 'C6': 1.0090, 'G6': 1.0091, 'C7': 1.0139}
TRI = load('Triangle6-Hit_v1_rr1_Sum.wav')


def play(bank, note, dur):
    """가장 가까운 음의 녹음을 살짝 빠르게/느리게 돌려 원하는 음을 낸다"""
    near = min(bank, key=lambda n: abs(midi(n) - midi(note)))
    r = 2 ** ((midi(note) - midi(near)) / 12) / (TUNE[near] if bank is GLO else 1); x = bank[near]
    y = np.interp(np.arange(0, min(len(x) - 1, dur * SR * r), r), np.arange(len(x)), x)
    f = int(len(y) * .55); y[-f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 2
    return y


def mix(parts, peak):
    """parts: (시작 초, 소리, 크기)"""
    n = max(int(t * SR) + len(y) for t, y, _ in parts); o = np.zeros(n)
    for t, y, g in parts: i = int(t * SR); o[i:i + len(y)] += y * g
    return o / np.abs(o).max() * peak


m = lambda n, d=.5: play(MAR, n, d)
g = lambda n, d=.8: play(GLO, n, d)
SOUNDS = {
    # 정답: 통-통↗ 연속으로 맞힐수록 한 단계씩 높아진다
    'ok1': mix([(0, m('G4'), .8), (.09, m('C5', .6), 1), (.09, g('C6', .7), .32)], .6),
    'ok2': mix([(0, m('A4'), .8), (.09, m('D5', .6), 1), (.09, g('D6', .7), .34)], .6),
    'ok3': mix([(0, m('C5'), .8), (.09, m('E5', .6), 1), (.09, g('E6', .7), .36)], .6),
    'ok4': mix([(0, m('C5'), .7), (.08, m('E5'), .85), (.16, m('G5', .7), 1), (.16, g('G5', .9), .4)], .6),
    # 짝 하나 맞힘: 가볍게 톡
    'pop': mix([(0, m('E5', .3), 1), (.01, g('E6', .4), .22)], .42),
    # 오답: 꾸짖지 않고 '통, 통' 살짝 내려온다
    'no': mix([(0, m('A3', .3), 1), (.13, m('F3', .45), .95)], .55),
    # 손님 입장: 문에 달린 종
    'door': mix([(0, g('G6', .9), .8), (.11, g('E6', 1.0), .9), (.0, TRI[:int(.8 * SR)] * np.linspace(1, 0, int(.8 * SR)) ** 2, .16)], .42),
    # 완료: 또르르 올라가서 반짝
    'win': mix([(0, m('C5'), .8), (.1, m('E5'), .85), (.2, m('G5'), .9), (.3, m('C5', .4), .5), (.42, m('E5', .9), .7), (.42, m('G5', .9), .7), (.42, m('C6', .9), 1),
                (.42, g('C6', 1.5), .4), (.54, g('E6', 1.3), .3), (.63, g('G6', 1.4), .26), (.42, TRI[:int(1.3 * SR)] * np.linspace(1, 0, int(1.3 * SR)) ** 2, .2)], .62),
}
OUT.mkdir(exist_ok=True)
for k, y in SOUNDS.items():
    y = np.concatenate([y, np.zeros(400)]).astype(np.float32)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', str(OUT / f'{k}.mp3')], input=y.tobytes(), check=True)
    sp = np.abs(np.fft.rfft(y * np.hanning(len(y)))); fr = np.fft.rfftfreq(len(y), 1 / SR)
    e = np.sqrt(np.convolve(y ** 2, np.ones(441) / 441, 'same'))
    print(f'{k:5s} {len(y)/SR:.2f}초  센 음 {fr[sp.argmax()]:.0f}Hz  소리 시작 {np.argmax(e > e.max() * .3)/SR*1000:.0f}밀리초  크기 {e.max():.2f}  파일 {(OUT / f"{k}.mp3").stat().st_size//1024}KB')

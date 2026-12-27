"""What the scores in this folder are written with: a thin layer over music-skill's builder.

    https://github.com/owoevan-dev/music-skill (set MUSIC_SKILL to its skills/music-production folder)

A bar is a string of sixteenths. A tune's bar holds notes ('A4 . . C5 = = ...'), a bass's degrees of the chord
('R---..5.R-..3.a.'), a drum's hits (X loud, x, o soft, g ghost) and a chord part's strikes ('x--...x-').
"""
import json
import os
import subprocess
import sys
from pathlib import Path

SKILL = Path(os.environ['MUSIC_SKILL'])
CONFIG = os.environ.get('MUSIC_SKILL_CONFIG') or str(Path.home() / '.music-skill' / 'config.json')
sys.path.insert(0, str(SKILL / 'scripts'))
from musiclib import blocks, expression  # noqa: E402
from musiclib.builder import Song, pitch_of  # noqa: E402
from musiclib.harmony import parse  # noqa: E402
from musiclib.voicing import voice_lead  # noqa: E402

HITS = {'X': 112, 'x': 90, 'o': 58, 'g': 30}


class Band:
    def __init__(self, ident, title, tempo, sections, style, idea, gives, words, meter=(4, 4), lufs=-16, layers=None, tail=12, **mix):
        self.ident, self.meter = ident, meter
        self.steps = int(meter[0] * 16 / meter[1])
        self.bars = sum(n for _, n in sections)
        self.song = Song(title, bars=self.bars, tempo=tempo, meter=meter, tail_seconds=tail, config=CONFIG, style=style)
        for name, n in sections:
            self.song.section(name, n)
        p = self.song.project
        p['performance'] = {'version': 2}
        p['loop'] = {'start_bar': 0, **({'layers': layers} if layers else {})}
        p['mix'].update({'target_lufs': lufs, **mix})
        p['association'] = {'source': 'draw', **words, 'whole': idea, 'gives': [{'level': a, 'what': b, 'where': c} for a, b, c in gives]}
        self.changes, self.free, self.tunes, self.backing = [], {}, [], []

    def chords(self, bars):
        """One string a bar; two chords in it share the bar."""
        for b, text in enumerate(bars):
            names = text.split()
            for i, name in enumerate(names):
                step = i * self.steps // len(names)
                self.song.harmony(b + 1, 1 + step / 4, name)
                self.changes.append((b, step, name))
        assert len(bars) == self.bars, f'{self.ident}: {len(bars)} bars of chords for {self.bars}'
        self.song.project['clock'].setdefault('meter', list(self.meter))

    def chord(self, bar, step):
        return [i for i, (b, s, _) in enumerate(self.changes) if (b, s) <= (bar, step)][-1]

    def part(self, name, role, sound, level, pan=0.0, rev=-18, swing=None, keys=None, feel=True, **mix):
        kind, _, what = sound.partition(':')
        fields = {'surge': {'engine': 'surge', 'surge': {'preset': what}, 'keys': keys or (24, 100)},
                  'synth': {'engine': 'synth', 'synth': {'preset': what}, 'keys': keys or (21, 108)},
                  'machine': {'engine': 'drum_synth', 'kit': {'style': what}, 'drums': True},
                  'noise': {'engine': 'noise'}}.get(kind) or {'instrument': sound}
        kit = mix.pop('kit', None)
        if kit:
            fields['kit'] = {**fields.get('kit', {}), **kit}
        if swing:
            ratio, unit = swing if isinstance(swing, tuple) else (swing, 0.25)
            fields['performance'] = {'swing': {'ratio': ratio, 'unit': unit}}
        part = self.song.part(name, role, mix={'level_dbfs': level, 'pan': pan, 'reverb_db': rev, **mix}, **fields)
        if not feel:
            self.free[name] = None
        elif isinstance(feel, dict):
            self.free[name] = feel
        return part

    def tune(self, part, bar, rows, vel=84, gate=None, up=0):
        """Rows of notes, one a bar, from `bar` (counted from 1)."""
        notes = []
        for r, row in enumerate(rows):
            cells = row.split()
            assert len(cells) == self.steps, f'{self.ident} bar {bar + r}: {len(cells)} steps'
            for i, cell in enumerate(cells):
                if cell == '=':
                    notes[-1][2] += 1
                elif cell != '.':
                    notes.append([bar + r, i, 1, cell])
        for k, (b, i, n, cell) in enumerate(notes):
            nxt = (notes[k + 1][0] - b) * self.steps + notes[k + 1][1] - i if k + 1 < len(notes) else (self.bars + 1 - b) * self.steps - i
            # a lone cell rings to the next note, up to an eighth and a half
            beats = n / 4 if n > 1 else min(nxt, 3) / 4
            pitches = [pitch_of(c) + up for c in cell.split('+')]
            at = (b - 1) * self.steps / 4 + i / 4
            for p in pitches:
                self.tunes.append((at, at + beats, p))
                part.note(b, 1 + i / 4, p, beats, velocity=vel + (5 if i % 8 == 0 else 0 if i % 4 == 0 else -5), gate=gate)

    def bass(self, part, bar, rows, low=28, vel=92, bars=None, gate=None):
        """R root, 3 third, 5 fifth, 7 seventh, 8 octave, a: a half step under the next root, A: one over it."""
        for r in range(bars or len(rows)):
            row, b = rows[r % len(rows)].replace(' ', ''), bar - 1 + r
            i = 0
            while i < len(row):
                if row[i] in '.-':
                    i += 1
                    continue
                n = 1
                while i + n < len(row) and row[i + n] == '-':
                    n += 1
                at = self.chord(b, i)
                here = parse(self.changes[at][2])
                root = low + (here['bass'] if here.get('bass') is not None else here['root']) - low % 12
                root += 12 if root < low else 0
                pcs = sorted((q - here['root']) % 12 for q in here['pcs'])
                third = next((q for q in pcs if q in (3, 4)), 5)
                fifth = next((q for q in pcs if q in (7, 6, 8)), 7)
                seventh = next((q for q in pcs if q in (10, 11, 9)), 12)
                nxt = parse(self.changes[(at + 1) % len(self.changes)][2])
                goal = low + (nxt['bass'] if nxt.get('bass') is not None else nxt['root']) - low % 12
                goal += 12 if goal < low else 0
                pitch = {'R': root, '3': root + third, '5': root + fifth, '7': root + seventh, '8': root + 12, 'a': goal - 1 if goal > low else goal + 11, 'A': goal + 1}[row[i]]
                part.note(b + 1, 1 + i / 4, pitch, n / 4, velocity=vel + (6 if i == 0 else 0 if i % 4 == 0 else -8), gate=gate)
                i += n

    def voicings(self, low, high, voices, **kw):
        return voice_lead([c for _, _, c in self.changes], voices=voices, low=low, high=high, **kw)

    def comp(self, part, bar, rows, low=52, high=74, voices=4, vel=66, bars=None, gate=None, tie=False):
        """Chords struck on x (o soft) and held through '-'. tie: a tone two chords share is held over the change."""
        v, last = self.voicings(low, high, voices), {}
        for r in range(bars or len(rows)):
            row, b = rows[r % len(rows)].replace(' ', ''), bar - 1 + r
            for i, ch in enumerate(row):
                if ch not in 'xo':
                    continue
                n = 1
                while i + n < len(row) and row[i + n] == '-':
                    n += 1
                at = b * self.steps / 4 + i / 4
                if tie and self.chord(b, i + n - 1) != self.chord(b, i):
                    # a chord that changes under a held one: hold each for its own share
                    cut = next(k for k in range(1, n) if self.chord(b, i + k) != self.chord(b, i))
                    spans = [(i, cut), (i + cut, n - cut)]
                else:
                    spans = [(i, n)]
                for at, p, n in [(b * self.steps / 4 + s / 4, p, m) for s, m in spans for p in v[self.chord(b, s)]]:
                    if tie and p in last and last[p][3] == at:
                        last[p][3] = at + n / 4
                        continue
                    note = [part, at, p, at + n / 4, vel - (16 if ch == 'o' else 0) + (4 if i % 8 == 0 else 0), gate]
                    self.backing.append(note)
                    last[p] = note

    def arp(self, part, bar, rows, low=60, high=84, voices=4, vel=70, bars=None, length=1, gate=None):
        """Voices of the chord one at a time: 0 the lowest, 4 to 7 the same an octave up."""
        v = self.voicings(low, high, voices)
        for r in range(bars or len(rows)):
            row, b = rows[r % len(rows)].replace(' ', ''), bar - 1 + r
            for i, ch in enumerate(row):
                if ch == '.':
                    continue
                k = int(ch)
                p = v[self.chord(b, i)][k % voices] + 12 * (k // voices)
                at = b * self.steps / 4 + i / 4
                self.backing.append([part, at, p, min(at + length / 4, self.bars * self.steps / 4), vel + (8 if i % 4 == 0 else 0 if i % 2 == 0 else -6), gate])

    def hits(self, part, bar, drums, bars=None, vel=0):
        """drums: {key: [rows]}; each key goes round its own rows."""
        for key, rows in drums.items():
            for r in range(bars or len(rows)):
                for i, ch in enumerate(rows[r % len(rows)].replace(' ', '')):
                    if ch != '.':
                        part.note(bar + r, 1 + i / 4, key, 0.25, velocity=min(127, HITS[ch] + vel - (6 if i % 4 else 0)))

    def back(self):
        """Writes the chord parts, without the notes that would grind a half step or a minor ninth against a tune."""
        per = self.steps / 4
        for part, on, p, off, vel, gate in self.backing:
            if any(abs(p - q) in (1, 13) and min(off, b) - max(on, a) >= 0.25 for a, b, q in self.tunes):
                continue
            part.note(int(on // per) + 1, 1 + on % per, p, off - on, velocity=vel, gate=gate)

    def save(self, folder):
        self.back()
        seed = blocks.seed(self.song.project['title'])
        expression.apply(self.song.project, self.free, seed, drift='time')
        folder.mkdir(parents=True, exist_ok=True)
        self.song.save(str(folder / 'song.json'))
        return folder / 'song.json'


def words(ident):
    """The words the piece was started from, kept in words.json."""
    return json.loads((Path(sys.argv[0]).parent / 'words.json').read_text(encoding='utf8'))[ident]


def pack(render, ident, folder):
    """The loop, or each of its layers, as the Ogg file the player gets."""
    ffmpeg = json.loads(Path(CONFIG).read_text(encoding='utf8'))['ffmpeg']['path']
    layers = sorted((render / 'layers').glob('*.wav'))
    for wav, name in [(p, f'{ident}_{p.stem}') for p in layers] or [(render / 'loop.wav', ident)]:
        subprocess.run([ffmpeg, '-v', 'error', '-y', '-i', str(wav), '-map_metadata', '-1', '-c:a', 'libvorbis', '-q:a', '2.5', str(folder / f'{name}.ogg')], check=True)


def main(scores, folder):
    """python <scores>.py <work folder> [ids]: writes, checks and renders each piece in the work folder, and puts its
    recording in `folder`."""
    work, only = Path(sys.argv[1]).resolve(), sys.argv[2:]
    folder.mkdir(exist_ok=True)
    studio = [sys.executable, str(SKILL / 'scripts' / 'studio.py')]
    for ident, score in scores.items():
        if only and ident not in only:
            continue
        song = score().save(work / ident)
        n = 1
        while (work / ident / f'r{n}').exists():
            n += 1
        out = subprocess.run([*studio, 'render', str(song), '--config', CONFIG, '--output', str(work / ident / f'r{n}'), '--jobs', os.environ.get('JOBS', '6')], capture_output=True, text=True, encoding='utf8')
        if out.returncode == 0:
            pack(work / ident / f'r{n}', ident, folder)
        print(f'== {ident} r{n}: {"rendered" if out.returncode == 0 else out.stdout[-2500:] + out.stderr[-2500:]}', flush=True)

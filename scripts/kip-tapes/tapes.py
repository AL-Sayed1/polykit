"""The four tapes of Kip's player (src/renderer/kip/sound.js), as scores. Each is one seamless loop.

    python scripts/kip-tapes/tapes.py <work folder> [lofi|synth|brew|chip]
"""
from pathlib import Path

from band import Band, main, words


def lofi():
    b = Band('lofi', 'Side A', 78, [('morning', 8), ('ferry', 8), ('evening', 8)], 'beats/lo-fi',
             'A muggy morning on the ferry to the zoo: a snorkel in a sack, a garlic roll, small sips of tea. A tortoise keeps pace on the quay, a '
             'hen clucks, a trowel rings on a magnet, and somewhere out past the rail a dolphin comes up once.',
             [('form', 'the ferry: leave, cross, come back the same way', 'morning, ferry, evening'), ('rhythm', 'the tortoise: a slow swung beat that never pushes', 'drums'),
              ('sounds', 'the dolphin: one flute line, only in the middle', 'ferry')], words('lofi'), lufs=-18)
    a = ['Abmaj7', 'Gm7', 'Fm7 Bb7', 'Ebmaj7', 'Abmaj7', 'Gm7 C7', 'Fm7 Bb7', 'Eb6']
    b.chords([*a, 'Cm7', 'Fm7', 'Bb7', 'Ebmaj7', 'Abmaj7', 'Dm7b5 G7', 'Cm7', 'Bbm7 Eb7', *a])
    swing = 0.58
    guitar = b.part('guitar', 'melody', 'iowa_guitar 0:24', -21, 0.1, -15, swing=swing, highpass=140, lowpass=6000, wow_flutter={'wow_cents': 5, 'wow_hz': 0.5}, delay={'beats': 0.75, 'feedback': 0.25, 'send_db': -20})
    first = ['. . . . G4 . Bb4 . C5 = = = Bb4 . G4 .', 'F4 . . . G4 = = = = = . . . . . .', '. . . . Ab4 . C5 . D5 = = . C5 . Bb4 .', 'G4 = = = = = = = . . . . Eb4 . F4 .',
             'G4 . . . Bb4 . C5 . Eb5 = = = C5 . Bb4 .', 'D5 = = = Bb4 . . . C5 . . . E5 . . .', 'Eb5 . C5 . Ab4 . . . D5 . C5 . Ab4 . F4 .', 'G4 = = = = = = = . . . . . . . .']
    b.tune(guitar, 1, first, vel=80)
    b.tune(guitar, 17, ['. . . . G4 . Bb4 . Eb5 = = = C5 . Bb4 .', 'F4 . . . G4 = = = = = . . D4 . F4 .', 'Ab4 . . . C5 . . . D5 = = . F5 . D5 .', 'Bb4 = = = = = G4 . . . . . Eb4 . F4 .',
                        *first[4:7], 'Eb4 = = = = = = = . . . . . . . .'], vel=82)
    flute = b.part('flute', 'melody', 'iowa_winds 0:73', -21, -0.05, -12, swing=swing, highpass=180, lowpass=6500)
    b.tune(flute, 9, ['Eb5 = = = = = D5 . C5 = = = G4 . . .', 'Ab4 = = = = = Bb4 . C5 = = = = = . .', 'D5 = = = = = C5 . Bb4 = = = F4 . . .', 'G4 = = = = = = = . . . . Bb4 . C5 .',
                      'Eb5 = = = = = F5 . G5 = = = Eb5 . C5 .', 'D5 = = = F5 = = . F5 . D5 . B4 . . .', 'C5 = = = = = = = . . G4 . Bb4 . C5 .', 'Db5 = = = Bb4 = = = Db5 . . . G4 . . .'], vel=78)
    keys = b.part('keys', 'harmony', 'surge:factory/keys/soft_suitcase', -22, -0.2, -16, swing=swing, highpass=150, lowpass=3600, wow_flutter={'wow_cents': 11, 'wow_hz': 0.6}, duck={'by': 'drums', 'keys': [36], 'depth_db': 3})
    b.comp(keys, 1, ['x-------..o---..', 'x-----..o-----..', 'x-------x-----..', 'x-------....o-..'], bars=24, low=53, high=74, vel=64)
    pad = b.part('pad', 'texture', 'surge:factory/pads/newton_was_evil', -33, 0.15, -10, highpass=220, lowpass=2600)
    b.comp(pad, 9, ['x---------------'], bars=16, low=58, high=77, voices=3, vel=54, tie=True)
    bass = b.part('bass', 'bass', 'bass_sneaky 0:32', -20, 0, None, swing=swing, lowpass=2400)
    b.bass(bass, 1, ['R-----..R-5---..', 'R-----R-....5-a-', 'R-----..R-----a-', 'R-----..5---..a-'], bars=24, vel=80)
    drums = b.part('drums', 'drums', 'rusty', -20, 0, -24, swing=swing, lowpass=5200, saturate=0.25, effects=[{'type': 'bitcrush', 'bits': 12, 'downsample': 2, 'mix': 0.5}])
    rest = '................'
    b.hits(drums, 1, {36: ['x......o..x.....', 'x.....x...x.....', 'x......o..x.....', 'x.....x...x..o..'], 37: ['....x.......x...'], 38: [rest, '..........g.....', rest, '.......g......gg'], 42: ['x.o.x.o.x.o.x.oo', 'x.o.x.o.x.o.x.o.']}, bars=8, vel=-10)
    b.hits(drums, 9, {36: ['x.........x.....', 'x.....o...x.....'], 38: ['....x.....g.x...', '....x..g....x..g'], 42: ['x.o.x.o.x.o.x.oo', 'x.o.x.oox.o.x...'], 46: [rest, '..............o.']}, bars=16, vel=-10)
    crackle = b.part('crackle', 'texture', 'noise:', -25, 0, None, level_mode='peak')
    crackle.note(1, 1, 60, 96, articulation='vinyl')
    return b


def synth():
    b = Band('synth', 'Midnight', 96, [('ramp', 8), ('road', 8), ('bridge', 8), ('city', 8)], 'electronic/synthwave',
             'Driving home from the bingo hall. The gondola lift is dark, a dishwasher runs in a lit kitchen, a gilded sign loses its fringe of bulbs, '
             'curtains shut one after another. Under the bridge a whirlpool turns; tendrils of fog, an elbow out of the window, a quilt on the back seat.',
             [('rhythm', 'the road: the bass never stops for anything', 'every section'), ('form', 'curtains: a layer opens or closes every eight bars', 'every section'),
              ('mix', 'fog: wide and far behind, one voice near', 'bridge')], words('synth'), lufs=-18)
    a = ['F#m7', 'Dmaj7', 'A', 'E', 'F#m7', 'Dmaj7', 'Bm7', 'C#m7']
    b.chords([*a, *a, 'Dmaj7', 'E', 'C#m7', 'F#m7', 'Dmaj7', 'E', 'A', 'C#7', *a[:7], 'C#7'])
    tune = ['C#5 = = = = = = = A4 . . . B4 . C#5 .', 'A4 = = = = = = = F#4 . . . A4 . . .', 'E5 = = = = = = = C#5 . . . D5 . E5 .', 'B4 = = = = = = = G#4 . . . B4 . . .',
            'C#5 = = = = = F#5 = = = = = E5 . C#5 .', 'D5 = = = = = = = A4 . . . D5 . E5 .', 'F#5 = = = = = E5 . D5 = = = B4 . D5 .']
    lead = b.part('lead', 'melody', 'surge:luna/leads/paraphonic_nl_bandpass_lead', -21, 0.03, -13, highpass=200, delay={'beats': 0.75, 'feedback': 0.35, 'send_db': -13, 'ping_pong': True})
    b.tune(lead, 9, [*tune, 'C#5 = = = = = = = G#4 = = = = = . .'], vel=82)
    b.tune(lead, 25, [*tune, 'C#5 = = = = = = = F5 = = = G#5 = = ='], vel=88)
    glass = b.part('glass', 'melody', 'synth:fm_bell', -25, -0.1, -10, highpass=300, lowpass=7000, delay={'beats': 1, 'feedback': 0.4, 'send_db': -12, 'ping_pong': True})
    b.tune(glass, 17, ['F#5 = = = A5 = = = = = = = F#5 . E5 .', 'G#5 = = = B5 = = = = = = = . . . .', 'E5 = = = G#5 = = = = = = = E5 . D5 .', 'C#5 = = = = = = = = = = = . . . .',
                       'F#5 = = = A5 = = = = = = = B5 . A5 .', 'G#5 = = = E5 = = = B4 = = = E5 . G#5 .', 'A5 = = = = = = = E5 = = = C#5 . . .', 'F5 = = = = = = = G#5 = = = B5 = = ='], vel=76)
    b.tune(glass, 29, ['C#6 . . . . . . . . . . . . . . .', '. . . . . . . . A5 . . . . . . .', 'F#6 . . . . . . . . . . . . . . .', '. . . . . . . . G#5 . . . . . . .'], vel=60)
    pad = b.part('pad', 'harmony', 'synth:pwm_strings', -26, 0, -9, highpass=180, lowpass=3800)
    b.comp(pad, 1, ['x---------------'], bars=32, low=54, high=74, vel=60, tie=True)
    arp = b.part('arp', 'rhythm', 'synth:pluck', -28, 0.3, -14, highpass=250, lowpass=6000, delay={'beats': 0.75, 'feedback': 0.4, 'send_db': -13, 'ping_pong': True})
    b.arp(arp, 1, ['0.2.1.3.2.1.3.2.', '0.2.1.3.4.3.2.1.'], bars=16, low=61, high=82, vel=62, length=1.5)
    b.arp(arp, 25, ['0121321201213212', '0121321243213212'], bars=8, low=61, high=82, vel=62)
    bass = b.part('bass', 'bass', 'synth:synthwave_bass', -20, 0, None, saturate=0.2, duck={'by': 'drums', 'keys': [36], 'depth_db': 4})
    b.bass(bass, 1, ['R-R-R-R-R-R-R-R-'], bars=8, low=30, vel=84, gate=0.8)
    b.bass(bass, 9, ['R-R-8-R-R-R-8-5-', 'R-R-8-R-R-R-5-a-'], bars=8, low=30, vel=88, gate=0.8)
    b.bass(bass, 17, ['R-R-R-R-R-R-R-R-', 'R-R-R-R-R-R-5-R-'], bars=8, low=30, vel=82, gate=0.8)
    b.bass(bass, 25, ['R-R-8-R-R-R-8-5-', 'R-R-8-R-R-R-5-a-'], bars=8, low=30, vel=92, gate=0.8)
    drums = b.part('drums', 'drums', 'machine:909', -20, 0, -14, lowpass=11000, kit={'gated_ms': 220})
    rest = '................'
    b.hits(drums, 1, {42: ['..x...x...x...xo']}, bars=8, vel=-20)
    b.hits(drums, 5, {36: ['x.......x.......']}, bars=4, vel=-8)
    b.hits(drums, 9, {36: ['x.......x.......', 'x.......x.x.....'], 38: ['....x.......x...'], 42: ['x.o.x.o.x.o.x.oo']}, bars=8, vel=-8)
    b.hits(drums, 17, {36: ['x...............'], 38: ['........x.......'], 42: ['..x...x...x...x.']}, bars=8, vel=-14)
    b.hits(drums, 25, {36: ['x.......x.......', 'x.......x.x.....'], 38: ['....x.......x...'], 42: ['x.o.x.o.x.o.x.oo'], 49: ['x...............', *[rest] * 7]}, bars=8, vel=-6)
    b.hits(drums, 24, {45: ['........x.x.....'], 41: ['............x.x.']}, vel=-6)
    return b


def brew():
    b = Band('brew', 'Counter Seat', 84, [('head', 8), ('piano', 8), ('head_again', 8)], 'jazz/modern-combo',
             'The corner table by the bookcase. A paperclip holds the menu shut, figs under glass, a thimble of milk. Somebody at the desk snores and is '
             'nudged. A spoon goes round, a finger crimps a paper cup, a sparrow chirps and twirls down the ramp, and the queue at the counter is a dam that never breaks.',
             [('sounds', 'the spoon: two quiet taps on a small bell, every fourth bar', 'every section'), ('rhythm', 'the snore: long notes that end late', 'sax'),
              ('form', 'a nudge: the piano takes over when the sax stops talking', 'piano')], words('brew'), lufs=-18)
    a = ['Fmaj7', 'Dm7', 'Gm7', 'C7', 'Am7 D7', 'Gm7 C7']
    b.chords([*a, 'Fmaj7 D7', 'Gm7 C7', 'Cm7', 'F7', 'Bbmaj7', 'Bbm6', 'Am7', 'D7', 'Gm7', 'C7', *a, 'Fmaj7', 'Gm7 C7'])
    swing = (0.62, 0.5)
    head = ['. . . . A4 . C5 . E5 = = = D5 . C5 .', 'A4 = = = = = F4 . . . . . . . . .', '. . . . Bb4 . D5 . F5 = = = D5 . Bb4 .', 'G4 = = = = = E4 . . . . . . . . .',
            '. . C5 . E5 . C5 . F#4 . A4 . C5 . Eb5 .', 'D5 = = = Bb4 . G4 . E4 . G4 . Bb4 . Db5 .']
    sax = b.part('sax', 'melody', 'vcsl_winds 0:66', -20, 0.08, -14, swing=swing, highpass=120, lowpass=7500)
    b.tune(sax, 1, [*head, 'C5 = = = = = A4 . F#4 = = = . . . .'], vel=76)
    b.tune(sax, 17, ['. . . . A4 . C5 . E5 = = = G5 . E5 .', 'D5 = = = = = A4 . F4 = = = . . . .', *head[2:], 'F4 = = = = = = = . . . . . . . .'], vel=80)
    piano = b.part('piano', 'melody', 'piano_salamander 0:0', -17, -0.15, -15, swing=swing, highpass=90)
    b.tune(piano, 8, ['. . . . . . . . . . G4 . Bb4 . B4 .', 'Eb5 . . . D5 . C5 . G4 = = = . . Bb4 .', 'A4 . C5 . Eb5 . G5 . F5 = = = . . . .', 'D5 . . . F5 . D5 . A5 = = = G5 . F5 .', 'Db5 . . . F5 . Db5 . G5 = = = . . . .',
                      'C5 . E5 . G5 . E5 . C5 . . . B4 . C5 .', 'A4 . C5 . F#5 . E5 . Eb5 = = = C5 . . .', 'D5 . Bb4 . G4 . Bb4 . D5 . F5 . A5 . G5 .', 'E5 . . . Db5 . Bb4 . G4 = = = . . . .'], vel=76)
    left = b.part('left', 'harmony', 'piano_salamander 0:0', -25, -0.15, -15, swing=swing, highpass=90)
    b.comp(left, 1, ['x---..x-......o-', '..x-....x---....', 'x---..x-........', '......x-..o-....'], bars=8, low=52, high=70, vel=58)
    b.comp(left, 9, ['x-------........', '......x-....x---'], bars=8, low=50, high=67, voices=3, vel=52)
    b.comp(left, 17, ['x---..x-......o-', '..x-....x---....', 'x---..x-........', '......x-..o-....'], bars=8, low=52, high=70, vel=60)
    bass = b.part('bass', 'bass', 'bass_sneaky 0:32', -21, 0, -24, swing=swing)
    b.bass(bass, 1, ['R---5---R---a---', 'R---3---5---a---', 'R---5---8---a---', 'R---3---5---a---'], bars=8, vel=80)
    b.bass(bass, 9, ['R---3---5---a---', 'R---5---7---a---', 'R---3---5---8---', 'R---5---3---a---'], bars=8, vel=82)
    b.bass(bass, 17, ['R---5---R---a---', 'R---3---5---a---', 'R---5---8---a---', 'R---3---5---a---'], bars=8, vel=82)
    drums = b.part('drums', 'drums', 'rusty', -21, 0.05, -18, swing=swing, lowpass=8500)
    b.hits(drums, 1, {51: ['x...x.o.x...x.o.'], 44: ['....x.......x...'], 36: ['o.......o.......'], 38: ['................', '..........g...g.', '................', '......g.....g.g.']}, bars=24, vel=-14)
    brush = b.part('brush', 'rhythm', 'noise:', -19, -0.2, -20, level_mode='peak', highpass=900, lowpass=5200)
    for bar in range(1, 25):
        for beat in (1, 2, 3, 4):
            brush.note(bar, beat, 60, 0.9, velocity=74 if beat % 2 == 0 else 52)
    spoon = b.part('spoon', 'accent', 'iowa_perc 0:10', -22, 0.4, -12, swing=swing)
    for bar in range(4, 25, 4):
        b.tune(spoon, bar, ['. . . . . . . . . . . . G7 . E7 .'], vel=46)
    return b


def chip():
    b = Band('chip', 'Extra Life', 112, [('level_one', 8), ('level_two', 8), ('bonus', 8), ('back_to_one', 8)], 'electronic/chiptune',
             'Under a shingle roof a boiler rasps and the lichen goes on growing over the granite. Somebody with ink on their thumb buckles a cookie tin, '
             'silt settles in a jar on the rug, and there is sorbet for whoever gets to the end.',
             [('sounds', 'four voices, as the old machines had', 'every section'), ('rhythm', 'the boiler: a round low pulse that keeps the room warm', 'bass'),
              ('form', 'the sorbet: a bonus round with long notes', 'bonus')], words('chip'), lufs=-19)
    a = ['C', 'Em', 'F', 'G', 'Am', 'F', 'Dm7', 'G']
    b.chords([*a, *a, 'F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'G7', *a])
    tune = ['E5 . G5 . E5 . D5 . C5 = = = . . D5 .', 'E5 . . . G5 . . . B4 = = = . . . .', 'A4 . C5 . F5 . E5 . D5 . C5 . A4 . . .', 'B4 . D5 . G5 = = = . . . . F5 . . .',
            'E5 . . . C5 . E5 . A5 = = = G5 . E5 .', 'F5 . . . A4 . C5 . F5 = = = E5 . D5 .']
    lead = b.part('lead', 'melody', 'synth:chip_pulse25', -22, 0.05, -20, feel=False, lowpass=6000, delay={'beats': 0.75, 'feedback': 0.3, 'send_db': -15, 'ping_pong': True})
    one = [*tune, 'D5 . F5 . A5 . F5 . D5 . . . E5 . F5 .', 'D5 = = = . . B4 . G4 . . . A4 . B4 .']
    b.tune(lead, 1, one, vel=78)
    b.tune(lead, 9, [*tune, 'D5 . F5 . A5 . C6 . B5 . A5 . F5 . . .', 'G5 = = = = = = = . . . . . . . .'], vel=80)
    b.tune(lead, 25, one, vel=82)
    soft = b.part('soft', 'melody', 'synth:chip_triangle', -20, -0.05, -14, feel=False, lowpass=7000, delay={'beats': 0.75, 'feedback': 0.35, 'send_db': -14, 'ping_pong': True})
    b.tune(soft, 17, ['C5 = = = F5 = = = A5 = = = G5 . F5 .', 'D5 = = = G5 = = = B5 = = = A5 . G5 .', 'G5 . E5 . B4 . E5 . G5 . . . B5 . . .', 'A5 = = = = = E5 . C5 . . . E5 . . .',
                      'C5 = = = F5 = = = A5 = = = C6 . A5 .', 'B5 . A5 . G5 . D5 . G5 . . . B4 . D5 .', 'E5 = = = G5 = = = C6 = = = = = . .', 'B5 . A5 . F5 . D5 . B4 . D5 . F5 . . .'], vel=80)
    echo = b.part('echo', 'rhythm', 'synth:chip_pulse12', -29, -0.35, -20, feel=False, lowpass=5000)
    b.arp(echo, 1, ['..0.1.2...0.2.1.', '..2.1.0...1.0.2.'], bars=8, low=60, high=79, voices=3, vel=62)
    b.arp(echo, 9, ['0.1.2.1.0.1.2.1.', '0.2.1.2.0.2.1.2.'], bars=8, low=60, high=79, voices=3, vel=64)
    b.arp(echo, 17, ['0120120120120120', '0210210210210210'], bars=8, low=60, high=79, voices=3, vel=56)
    b.arp(echo, 25, ['0.1.2.1.0.1.2.1.', '0.2.1.2.3.2.1.2.'], bars=8, low=60, high=79, voices=3, vel=66)
    bass = b.part('bass', 'bass', 'synth:chip_triangle', -21, 0, None, feel=False)
    b.bass(bass, 1, ['R---..R-5---..5-', 'R---..R-5---a---'], bars=8, low=36, vel=84, gate=0.85)
    b.bass(bass, 9, ['R-..R-R-8-..5-..', 'R-..R-R-5-..a-..'], bars=8, low=36, vel=88, gate=0.85)
    b.bass(bass, 17, ['R-------5-------', 'R-------5---a---'], bars=8, low=36, vel=84, gate=0.9)
    b.bass(bass, 25, ['R-..R-R-8-..5-..', 'R-..R-R-5-..a-..'], bars=8, low=36, vel=88, gate=0.85)
    drums = b.part('drums', 'rhythm', 'synth:chip_noise', -26, 0, -26, feel=False)
    rest = '................'
    b.hits(drums, 1, {36: ['x.......x.......'], 72: ['....o.......o...'], 96: ['..o...o...o...o.']}, bars=8, vel=-10)
    b.hits(drums, 9, {36: ['x.....x.x.......', 'x.....x.x.....x.'], 72: ['....x.......x...'], 96: ['..o.o.o...o.o.oo']}, bars=8, vel=-6)
    b.hits(drums, 17, {36: ['x...............'], 72: [rest, '............o...'], 96: ['....o...o...o...']}, bars=8, vel=-12)
    b.hits(drums, 25, {36: ['x.....x.x.......', 'x.....x.x.....x.'], 72: [*['....x.......x...'] * 7, '....x...x.x.xxxx'], 96: ['..o.o.o...o.o.oo']}, bars=8, vel=-6)
    return b


if __name__ == '__main__':
    main({'lofi': lofi, 'synth': synth, 'brew': brew, 'chip': chip}, Path(__file__).resolve().parents[2] / 'assets' / 'tapes')

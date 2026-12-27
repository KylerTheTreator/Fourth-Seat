# Music

Written by `node design/sounds/render.mjs music`. 83.2 s loop, 654 KB MP3.
Peak -14.0 dBFS, RMS -31.1 dBFS, loudest 100 ms as heard -23.0 dB.
Seam: the half second around the start against the same music one loop later differs by -46.9 dBFS at most.
`music-seam.wav` is the last four bars running into the first four, as they repeat in the game.

## Timing against the beat

Milliseconds between the beat a note is written on and the moment it is heard, for every note of the loop: middle value
(earliest to latest). "Attack" is half way up to the loudest point (for piano and vibraphone, which ring on: the first steep rise), "peak" is the loudest point (5 ms RMS). Measured on
each instrument's own track, which are then added up to the file that ships. The build stops if the attack of any
instrument, or the peak of a drum, is more than 15 ms off. Notes too soft to tell from the one still ringing are not counted.

| Instrument | Notes | Measured | Attack | Peak |
|---|---|---|---|---|
| Brush slap | 64 | 64 | -9 (-10 to -8) | 9 (8 to 9) |
| Ride cymbal | 192 | 192 | -1 (-2 to 0) | 2 (1 to 3) |
| Upright bass | 64 | 64 | 0 (-8 to 10) | 12 (6 to 25) |
| Electric piano | 50 | 50 | 0 (-1 to 3) | 54 (14 to 145) |
| Vibraphone | 63 | 63 | 1 (-1 to 12) | 56 (25 to 69) |

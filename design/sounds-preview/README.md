# Sound previews

Written by `node design/sounds/render.mjs`; do not edit. The WAV files are what goes into the MP3 encoder.
Peak and RMS in dBFS (RMS from the first to the last audible moment). "Heard" is the loudest 100 ms with the ear's
weighting (ITU-R BS.1770), the fair way to compare a click with a chime.

| Sound | When | Seconds | Peak | RMS | Heard | MP3 KB |
|---|---|---|---|---|---|---|
| discard | My discard: tile clack | 0.16 | -7.0 | -18.7 | -21.0 | 2.4 |
| discardOther | Another player discards: softer clack | 0.16 | -8.3 | -23.1 | -26.0 | 2.4 |
| draw | Another player draws: soft tick | 0.10 | -12.8 | -25.1 | -30.0 | 1.5 |
| expose | Call or expose: double clack, short chime | 1.10 | -7.0 | -26.4 | -20.0 | 13.5 |
| pass | Charleston pass: swish | 0.60 | -8.7 | -28.2 | -24.0 | 7.3 |
| swap | Joker swap: clack, clack, sparkle | 0.95 | -7.0 | -25.5 | -21.0 | 11.6 |
| call | You may call this tile: clack, rising two notes | 1.15 | -7.5 | -24.2 | -20.0 | 14.1 |
| yourTurn | My turn: tick and one gentle note | 0.80 | -11.8 | -26.8 | -23.0 | 9.8 |
| refused | Move not possible: two low wooden notes | 0.42 | -13.4 | -25.7 | -23.0 | 5.5 |
| mahjong | Mahjong: short flourish | 2.50 | -8.1 | -23.5 | -18.0 | 29.7 |
| end | Wall game or dead hand: soft low notes | 1.90 | -12.5 | -26.2 | -22.0 | 22.7 |
| tick | Last 3 seconds: quiet tick | 0.10 | -10.2 | -23.0 | -27.0 | 1.5 |

All effects together: 122 KB.

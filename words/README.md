# Word list

`words.js` holds every word Chain mode accepts (3 to 18 letters), as one string so
the game also works when `index.html` is opened directly from disk.

Six groups separated by `|`, most common first. Words within a group are separated by spaces.
Hints and suggestions only come from the first three groups; words that would be
unpleasant to suggest were moved to the fourth, where they are still accepted.

| Group | Source |
| --- | --- |
| 1, 2, 3 | SCOWL sizes 10, 20, 35 |
| 4 | SCOWL sizes 40, 50, moved words, a few modern additions |
| 5 | SCOWL sizes 55, 60 |
| 6 | SCOWL size 70 and the rest of ENABLE |

To add a missing word, put it in group 4.

SCOWL comes from the `wordlist-english` npm package (see `SCOWL-COPYRIGHT.txt`), and
includes American, British, Canadian and Australian spellings. ENABLE is public domain.

// The Daily challenge: one puzzle per calendar day, the same for everyone.
//
// Puzzles are worked out from the date, so there's no server. That means changing
// STARTING_LETTERS, CURVEBALLS or the picking logic changes today's puzzle for anyone
// who hasn't loaded the new version, so release changes like that with care.
const Daily = (() => {
    const DAY_ONE = Date.UTC(2026, 11, 23); // the date of Daily #1
    const MS_PER_DAY = 24 * 60 * 60 * 1000;

    const LENGTH = 10;
    const CURVEBALL_POSITIONS = [3, 6, 9]; // the 3rd, 6th and 9th words
    const CURVEBALL_BONUS = 5;
    const STARTING_LETTERS = 'abcdefghilmnoprstw';

    // Every rule can be met with everyday words from every starting letter.
    // The text completes "5 Bonus points if your word...", with the part between asterisks highlighted.
    const CURVEBALLS = [
        () => ({ text: 'has *7 or more letters*', test: word => word.length >= 7 }),
        () => ({ text: 'has *exactly 5 letters*', test: word => word.length === 5 }),
        () => ({ text: 'has *a double letter* (like “apple”)', test: word => /(.)\1/.test(word) }),
        () => ({ text: 'has *3 or more vowels* (A, E, I, O, U)', test: word => (word.match(/[aeiou]/g) || []).length >= 3 }),
        () => ({ text: '*doesn’t end in E, S or D*', test: word => !/[esd]$/.test(word) }),
        random => {
            const letter = 'nort'[Math.floor(random() * 4)];
            return { text: `has *the letter ${letter.toUpperCase()}* in it`, test: word => word.includes(letter) };
        }
    ];

    // The player's own calendar day. Built from the local date so clock changes can't skip a day.
    function today() {
        const now = new Date();
        return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - DAY_ONE) / MS_PER_DAY) + 1;
    }

    // Repeatable random numbers: the same seed always gives the same sequence (mulberry32).
    function seededRandom(seed) {
        let state = Math.imul(seed + 1, 0x9E3779B1);
        return () => {
            state = (state + 0x6D2B79F5) | 0;
            let t = Math.imul(state ^ (state >>> 15), 1 | state);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function shuffle(items, random) {
        const result = [...items];
        for (let i = result.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]];
        }
        return result;
    }

    function puzzle(day) {
        // Go through every letter in a shuffled order before any letter comes up again.
        const cycle = Math.floor(day / STARTING_LETTERS.length);
        const position = day - cycle * STARTING_LETTERS.length;
        const letter = shuffle(STARTING_LETTERS, seededRandom(-1 - cycle))[position];

        const random = seededRandom(day);
        const rules = shuffle(CURVEBALLS, random).slice(0, CURVEBALL_POSITIONS.length).map(make => make(random));
        return { day, letter, rules };
    }

    // The curveball for a word, counting from 1, or undefined if it doesn't have one.
    function curveball(day, position) {
        return puzzle(day).rules[CURVEBALL_POSITIONS.indexOf(position)];
    }

    /* Saved progress. Saving after every word and hint keeps it to one attempt. */

    function load(day) {
        const saved = JSON.parse(localStorage.getItem('wordGameDaily'));
        return saved && saved.day === day ? saved : null;
    }

    function save(day, chain, done) {
        localStorage.setItem('wordGameDaily', JSON.stringify({ ...chain, reached: [...chain.reached], day, done }));
    }

    function status() {
        const saved = load(today());
        if (!saved) return 'new';
        return saved.done ? 'done' : 'started';
    }

    function loadStats() {
        return JSON.parse(localStorage.getItem('wordGameDailyStats')) || { played: 0, best: 0, streak: 0, lastDay: null };
    }

    // The streak still counts today if yesterday's Daily was finished.
    function currentStreak() {
        const { streak, lastDay } = loadStats();
        return lastDay !== null && lastDay >= today() - 1 ? streak : 0;
    }

    function recordResult(day, score) {
        const stats = loadStats();
        if (stats.lastDay === day) return;
        stats.streak = stats.lastDay === day - 1 ? stats.streak + 1 : 1;
        stats.lastDay = day;
        stats.played++;
        stats.best = Math.max(stats.best, score);
        localStorage.setItem('wordGameDailyStats', JSON.stringify(stats));
    }

    /* Sharing: shows how the round went without giving away any words or letters. */

    function shareText(day, chain) {
        const squares = chain.links.map(link => {
            if (link.curveball) return link.curveball === 'hit' ? '⭐' : '⚪';
            return link.isNewLetter ? '🟪' : '⬜';
        }).join('');
        const hits = chain.links.filter(link => link.curveball === 'hit').length;
        const hints = chain.links.reduce((total, link) => total + link.hintsUsed, 0);
        const site = location.protocol === 'file:' ? 'https://wordwiz.xyz' : location.origin;
        return [
            `WordWiz Daily #${day}`,
            `${chain.score} points`,
            `Curveballs: ${hits}/${CURVEBALL_POSITIONS.length} · Hints: ${hints || 'none'}`,
            squares,
            `${site}/#daily`
        ].join('\n');
    }

    return { LENGTH, CURVEBALL_BONUS, STARTING_LETTERS, today, puzzle, curveball, load, save, status,
        loadStats, currentStreak, recordResult, shareText };
})();

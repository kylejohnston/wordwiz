const byId = id => document.getElementById(id);

const overlay = byId('overlay');
const logoElement = byId('logo');
const modeInputs = document.querySelectorAll('input[name="mode"]');
const seedLetterInput = byId('seed-letter');
const startGameButton = byId('start-game');
const stopGameButton = byId('stop-game');
const shareButton = byId('share');
const playAgainButton = byId('play-again');
const gameContainer = byId('game-container');
const wordInput = byId('word-input');
const submitButton = byId('submit-word');
const messageElement = byId('message');
const wordListElement = byId('word-list');
const historyContainer = byId('history-container');
const timerElement = byId('timer');
const timerContainer = byId('timer-container');
const timerToggle = byId('timer-toggle');
const chainStatusElement = byId('chain-status');
const chainWordsElement = byId('chain-words');
const chainScoresElement = byId('chain-scores');
const dailyScoresElement = byId('daily-scores');
const promptElement = byId('prompt');
const nextLetterElement = byId('next-letter');
const lettersElement = byId('letters');
const hintButton = byId('hint');
const hintText = byId('hint-text');
const pointsElement = byId('points');
const announcerElement = byId('announcer');
const summaryElement = byId('summary');
const summaryDetailsElement = byId('summary-details');

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

// Chain mode settings. These control how gentle the game feels.
const CHAIN_LENGTH = 20;            // words in a round without the timer
const MIN_WORD_LENGTH = 3;
const NEW_LETTER_BONUS = 5;
const MESSAGE_DURATION = 4000;      // milliseconds a message covers a prompt
const MESSAGE_FADE = 300;           // milliseconds, matches .leaving in style.css
const LAST_WORD_PAUSE = 1600;       // milliseconds to see the last word's points before the results
const TRICKY_SECONDS = 8;           // slower than this counts as a tricky letter
const ROUND_SECONDS = 60;           // also the most time a player can bank
const MAX_SECONDS_PER_WORD = 8;     // drops by 1 every ten words...
const MIN_SECONDS_PER_WORD = 2;     // ...but never below this

let mode = 'classic';
let playing = false;
let seedLetter = '';
let words = [];
let wordsUntilReward = 5;
let stats = JSON.parse(localStorage.getItem('wordGameStats')) || {};
let chainStats = JSON.parse(localStorage.getItem('wordGameChainStats')) || {};
let timer;
let messageTimer;
let timeLeft = ROUND_SECONDS;
let timerEnabled = false;
let chain = null;
let dailyNumber = 0; // which Daily is being played

/* Word list */

// Six groups of words, most common first. See words/README.md.
let wordGroups = null;
let dictionary = null;

function loadDictionary() {
    if (dictionary) return true;
    if (!window.WORDWIZ_WORDS) return false;
    wordGroups = window.WORDWIZ_WORDS.split('|').map(group => group.split(' '));
    dictionary = new Map();
    wordGroups.forEach((group, rank) => group.forEach(word => dictionary.set(word, rank)));
    return true;
}

// Everyday words starting with a letter ('' for any), leaving out words already played.
function everydayWords(letter, count, matches = () => true) {
    const found = [];
    for (let rank = 0; rank < 3 && found.length < count; rank++) {
        const options = wordGroups[rank].filter(word =>
            word.startsWith(letter) && word.length >= 4 && word.length <= 7 && !words.includes(word) && matches(word));
        while (options.length && found.length < count) {
            found.push(options.splice(Math.floor(Math.random() * options.length), 1)[0]);
        }
    }
    return found;
}

/* Setup */

startGameButton.addEventListener('click', () => startGame());
stopGameButton.addEventListener('click', stopGame);
playAgainButton.addEventListener('click', () => startGame(seedLetter));
submitButton.addEventListener('click', submitWord);
hintButton.addEventListener('click', showHint);
shareButton.addEventListener('click', shareResult);
// Yesterday's Daily may still be on screen when the player comes back to the tab.
document.addEventListener('visibilitychange', () => {
    if (document.hidden || playing) return;
    updateStartButton();
    updateHistory();
});
wordInput.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) submitWord();
});
seedLetterInput.addEventListener('input', updateStartButton);
// Typing clears an error, which brings back any prompt it was covering.
wordInput.addEventListener('input', () => {
    if (messageElement.textContent) showMessage('');
});
seedLetterInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !startGameButton.disabled) {
        event.preventDefault();
        startGame();
    }
});
modeInputs.forEach(input => input.addEventListener('change', () => {
    setMode(input.value);
    localStorage.setItem('wordGameMode', mode);
}));
timerToggle.addEventListener('keydown', event => {
    if (event.key === 'Enter') timerToggle.click();
});

function setMode(newMode) {
    mode = newMode;
    modeInputs.forEach(input => {
        input.checked = input.value === mode;
        // On narrow screens the modes scroll sideways, so bring the chosen one into view.
        if (input.checked) {
            const bar = input.closest('.modes');
            const label = input.parentElement;
            bar.scrollLeft = label.offsetLeft - (bar.clientWidth - label.offsetWidth) / 2;
        }
    });
    document.body.dataset.mode = mode;
    updateStartButton();
}

// Chain and Daily share the same rules: each word starts with the last letter of the one before.
function isChained() {
    return mode !== 'classic';
}

function isLetter(value) {
    return /^[a-z]$/i.test(value);
}

function updateStartButton() {
    // Chain and Daily pick their own letter, so they're always ready to start.
    const ready = isChained() || isLetter(seedLetterInput.value);
    const dailyLabels = { new: 'START', started: 'RESUME', done: 'SEE RESULT' };
    startGameButton.textContent = mode === 'daily' ? dailyLabels[Daily.status()] : 'START';
    startGameButton.disabled = playing || !ready;
    startGameButton.classList.toggle('disabled', startGameButton.disabled);
}

function setPlaying(value) {
    playing = value;
    document.body.classList.toggle('playing', value);
    [...modeInputs, seedLetterInput, timerToggle].forEach(input => { input.disabled = value; });
    updateStartButton();
}

/* Running a game */

function startGame(letter = seedLetterInput.value) {
    clearInterval(timer);
    Sounds.unlock();

    seedLetter = letter.toLowerCase();
    if (mode === 'chain') {
        seedLetter = Daily.STARTING_LETTERS[Math.floor(Math.random() * Daily.STARTING_LETTERS.length)];
    } else if (mode === 'daily') {
        // Someone who starts just before midnight finishes the puzzle they started.
        dailyNumber = Daily.today();
        seedLetter = Daily.puzzle(dailyNumber).letter;
    }
    if (!isLetter(seedLetter)) return;

    words = [];
    chain = null;
    timerEnabled = timerToggle.checked && mode !== 'daily';
    timeLeft = ROUND_SECONDS;
    setPlaying(true);

    gameContainer.className = `shadow ${mode}${isChained() ? ' chained' : ''}`;
    gameContainer.style.display = 'flex';
    timerElement.style.display = 'flex';
    timerContainer.hidden = !timerEnabled;
    updateTimerDisplay();
    summaryElement.innerHTML = '';
    summaryDetailsElement.innerHTML = '';
    pointsElement.innerHTML = '';
    announcerElement.textContent = '';
    showMessage('');
    showNextLetter(seedLetter);
    wordInput.value = '';
    stopGameButton.disabled = false;
    stopGameButton.textContent = { classic: 'Stop Game', chain: 'Finish now', daily: 'Save for later' }[mode];
    overlay.classList.add('active');
    logoElement.classList.add('active');

    if (isChained()) {
        startChain();
    } else {
        wordsUntilReward = randomRewardGap();
        updateWordList();
        updateStats();
        if (timerEnabled) startTimer();
    }
    // "Play again" can be below the top of the screen, so the new round can start off screen.
    if (gameContainer.getBoundingClientRect().top < 0) gameContainer.scrollIntoView();
    if (playing) wordInput.focus();
}

function stopGame() {
    // Finishing a chain early still counts. Pressing the button again closes the results.
    // A Daily just closes: it's already saved and can be resumed.
    if (playing && mode === 'chain' && words.length > 0) {
        endChain();
        return;
    }
    clearInterval(timer);
    setPlaying(false);
    gameContainer.style.display = 'none';
    seedLetterInput.value = '';
    updateStartButton();
    stopGameButton.disabled = true;
    overlay.classList.remove('active');
    logoElement.classList.remove('active');
    (isChained() ? startGameButton : seedLetterInput).focus();
}

function showResults() {
    clearInterval(timer);
    setPlaying(false);
    gameContainer.classList.add('finished');
    stopGameButton.textContent = 'Done';
    // Focus the heading, not a button: someone still typing when the clock runs out
    // would otherwise press Enter and skip straight past their results.
    messageElement.focus({ preventScroll: true });
    logoElement.scrollIntoView();
}

function startTimer() {
    clearInterval(timer);
    timer = setInterval(() => {
        if (document.hidden) return; // pause while the player is in another tab
        timeLeft--;
        updateTimerDisplay();
        if (timeLeft <= 0) {
            if (mode === 'chain') endChain();
            else endClassic();
        } else if (timeLeft <= 5) {
            Sounds.play('tick');
        }
    }, 1000);
}

function updateTimerDisplay() {
    const minutes = Math.floor(timeLeft / 60);
    const seconds = timeLeft % 60;
    timerElement.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

// Messages and prompts share one space, so only one shows at a time.
// A message covering a prompt fades out after a few seconds to bring the prompt back.
function showMessage(text) {
    clearTimeout(messageTimer);
    messageElement.classList.remove('leaving');
    messageElement.textContent = text;
    updatePrompt();

    if (!text || !promptHtml()) return;
    messageTimer = setTimeout(() => {
        messageElement.classList.add('leaving');
        messageTimer = setTimeout(() => showMessage(''), MESSAGE_FADE);
    }, MESSAGE_DURATION);
}

function showNextLetter(letter) {
    nextLetterElement.textContent = letter ? letter.toUpperCase() : 'Any';
    nextLetterElement.setAttribute('aria-label',
        letter ? `Next word starts with ${letter.toUpperCase()}` : 'Next word can start with any letter');
}

function rejectWord(text) {
    showMessage(text);
    Sounds.play('miss');
    wordInput.focus();
    wordInput.select();
}

function submitWord() {
    if (!playing) return;
    const word = wordInput.value.toLowerCase().trim();
    if (word.length === 0) {
        showMessage('Please enter a word.');
        wordInput.focus();
        return;
    }
    if (isChained()) submitChainWord(word);
    else submitClassicWord(word);
}

function celebrate() {
    // The confetti library loads from a CDN, so it may be missing offline.
    if (typeof confetti !== 'function') return;
    confetti({
        particleCount: 200,
        spread: 360,
        origin: { y: 0.6 },
        zIndex: 1100,
        disableForReducedMotion: true,
    });
}

/* Chain mode, also used by the Daily */

function startChain() {
    if (!loadDictionary()) {
        showMessage('Loading words…');
        gameContainer.classList.add('loading');
        waitForWords();
        return;
    }
    gameContainer.classList.remove('loading');
    if (mode === 'daily' && resumeDaily()) return;
    chain = {
        letter: seedLetter, // '' means any letter
        reached: new Set([seedLetter]),
        links: [],
        score: 0,
        hint: null,
        letterShownAt: Date.now(),
    };
    showMessage('');
    updateChain();
}

function roundLength() {
    return mode === 'daily' ? Daily.LENGTH : CHAIN_LENGTH;
}

function isRoundComplete() {
    return !timerEnabled && words.length === roundLength();
}

// The bonus for the word being played now, if there is one.
function currentBonus() {
    return mode === 'daily' ? Daily.bonus(dailyNumber, words.length + 1) : undefined;
}

function waitForWords(attempts = 0) {
    setTimeout(() => {
        if (!playing || chain || !isChained()) return;
        if (window.WORDWIZ_WORDS) {
            startChain();
            if (playing) wordInput.focus();
        } else if (attempts > 100) {
            showMessage('The word list didn’t load. Check your connection, then reload the page.');
        } else {
            waitForWords(attempts + 1);
        }
    }, 200);
}

function submitChainWord(word) {
    if (!chain || isRoundComplete()) return;
    if (!/^[a-z]+$/.test(word)) {
        rejectWord('Use letters only, with no spaces.');
    } else if (chain.letter && word[0] !== chain.letter) {
        rejectWord(`Your word needs to start with ${chain.letter.toUpperCase()}.`);
    } else if (word.length < MIN_WORD_LENGTH) {
        rejectWord(`Words need at least ${MIN_WORD_LENGTH} letters.`);
    } else if (words.includes(word)) {
        rejectWord(`You already used “${word}”.`);
    } else if (!dictionary.has(word)) {
        rejectWord(`“${word}” isn’t in the word list.`);
    } else {
        addLink(word);
    }
}

function addLink(word) {
    const lastLetter = word[word.length - 1];
    const isNewLetter = !chain.reached.has(lastLetter);
    const hintsUsed = chain.hint ? chain.hint.shown - 1 : 0;
    const points = Math.max(1, word.length - hintsUsed);
    const now = Date.now();
    const rule = currentBonus();
    const bonus = rule && (rule.test(word) ? 'hit' : 'missed');

    words.push(word);
    chain.links.push({
        word,
        startedWith: chain.letter,
        hintsUsed,
        isNewLetter,
        bonus,
        seconds: (now - chain.letterShownAt) / 1000,
    });
    chain.reached.add(lastLetter);
    chain.score += points + (isNewLetter ? NEW_LETTER_BONUS : 0) + (bonus === 'hit' ? Daily.BONUS_POINTS : 0);
    chain.letter = lastLetter === 'x' ? '' : lastLetter;
    chain.hint = null;
    chain.letterShownAt = now;

    let message = `+${points} for "${word}"`;
    if (isNewLetter) message += `, +${NEW_LETTER_BONUS} for reaching ${lastLetter.toUpperCase()}`;
    if (bonus === 'hit') message += `, +${Daily.BONUS_POINTS} bonus`;
    message += chain.letter ? `. Next letter: ${chain.letter.toUpperCase()}` : '. Now use any letter';

    if (timerEnabled) {
        // The clock waits for the first word, so there's no rush at the start.
        if (words.length === 1) {
            startTimer();
        } else {
            const mostSeconds = Math.max(MIN_SECONDS_PER_WORD, MAX_SECONDS_PER_WORD - Math.floor(words.length / 10));
            timeLeft = Math.min(ROUND_SECONDS, timeLeft + Math.min(word.length, mostSeconds));
            updateTimerDisplay();
        }
    }

    wordInput.value = '';
    wordInput.focus();
    announcerElement.textContent = message;
    showMessage(chain.letter || isRoundComplete() ? '' : 'X is wild! Use any letter.');
    updateChain();
    showPoints([
        ['length', `+${points}`],
        isNewLetter && ['letter', `+${NEW_LETTER_BONUS}`],
        bonus === 'hit' && ['bonus', `+${Daily.BONUS_POINTS}!`],
    ].filter(Boolean));

    const complete = isRoundComplete();
    if (mode === 'daily') Daily.save(dailyNumber, chain, complete);

    if (complete) {
        if (mode === 'daily') recordDaily();
        const finished = chain;
        setTimeout(() => {
            // The player may have closed the round already.
            if (!playing || chain !== finished) return;
            if (mode === 'daily') endDaily();
            else endChain();
        }, LAST_WORD_PAUSE);
    }
    if (bonus === 'hit' || words.length % 10 === 0) {
        Sounds.play('reward');
    } else {
        Sounds.play(isNewLetter ? 'newLetter' : 'word', words.length - 1);
    }
}

// Points jump out of the newest word, then drift away and fade.
function showPoints(values) {
    const word = chainWordsElement.firstElementChild;
    const left = word.offsetLeft;
    const right = left + word.offsetWidth;
    const positions = { length: left - 4, letter: right - 20, bonus: (left + right) / 2 - 20 };

    pointsElement.replaceChildren(...values.map(([kind, text]) => {
        const element = document.createElement('span');
        element.className = kind;
        element.textContent = text;
        element.style.left = `${positions[kind]}px`;
        element.addEventListener('animationend', () => element.remove());
        return element;
    }));
}

function showHint() {
    if (!playing || !chain || isRoundComplete()) return;
    if (!chain.hint) {
        const rule = currentBonus();
        const [word] = [
            ...(rule ? everydayWords(chain.letter, 1, rule.test) : []),
            ...everydayWords(chain.letter, 1),
        ];
        if (!word) {
            hintText.textContent = 'No hints left for this letter.';
            return;
        }
        chain.hint = { word, shown: 1 };
    }
    // The first letter is already known, so every press reveals a new one.
    chain.hint.shown = Math.min(chain.hint.word.length, chain.hint.shown + 1);
    updateHint();
    if (mode === 'daily') Daily.save(dailyNumber, chain, false);
    Sounds.play('hint');
    wordInput.focus();
}

function updateHint() {
    // The hint takes the place of the exit button until the word is played.
    gameContainer.classList.toggle('hinting', Boolean(chain.hint));
    if (!chain.hint) {
        hintText.textContent = '';
        hintButton.textContent = 'Hint';
        hintButton.disabled = false;
        return;
    }
    const { word, shown } = chain.hint;
    hintText.textContent = word.slice(0, shown).toUpperCase() + Array(word.length - shown).fill('_').join(' ');
    hintButton.textContent = 'Another letter';
    hintButton.disabled = shown === word.length;
}

function chainWordsHtml(list = words) {
    return list.map(word =>
        `<span class="link">${word.slice(0, -1)}<b>${word.slice(-1)}</b></span>`).join('');
}

function updateChain() {
    const progress = timerEnabled
        ? `Words: <b>${words.length}</b>`
        : `Word <b>${Math.min(words.length + 1, roundLength())}</b> of <b>${roundLength()}</b>`;
    chainStatusElement.innerHTML = `<span>${progress}</span><span>Score: <b>${chain.score}</b></span>`;

    // Newest first, so the word that matters is always in view.
    chainWordsElement.innerHTML = chainWordsHtml([...words].reverse());
    chainWordsElement.scrollLeft = 0;

    updatePrompt();
    showNextLetter(chain.letter);

    lettersElement.innerHTML = [...ALPHABET].map(letter =>
        `<span class="${chain.reached.has(letter) ? 'reached' : ''}">${letter.toUpperCase()}</span>`).join('');
    lettersElement.setAttribute('aria-label',
        `Letters reached: ${[...chain.reached].sort().join(', ').toUpperCase()}`);
    updateHint();
}

// How to start for the first word, then the bonus on words that have one.
function promptHtml() {
    if (!playing || (isChained() && !chain)) return '';
    if (words.length === 0) return `Enter any word that starts with&nbsp;<b>${seedLetter.toUpperCase()}</b>`;
    const rule = chain && currentBonus();
    if (!rule) return '';
    return `<b>${Daily.BONUS_POINTS} Bonus points</b> if your word ${rule.text.replace(/\*(.+)\*/, '<b>$1</b>')}`;
}

function updatePrompt() {
    const html = promptHtml();
    promptElement.hidden = !html || messageElement.textContent !== '';
    promptElement.innerHTML = html;
}

function endChain() {
    const key = timerEnabled ? 'timed' : 'untimed';
    const previousBest = chainStats[key] || 0;
    const isBest = chain.score > previousBest;
    if (isBest) {
        chainStats[key] = chain.score;
        localStorage.setItem('wordGameChainStats', JSON.stringify(chainStats));
        updateHistory();
    }

    const complete = !timerEnabled && words.length === CHAIN_LENGTH;
    showMessage(timerEnabled && timeLeft <= 0 ? 'Time’s up!' : complete ? 'Chain complete!' : 'Nice chain!');
    showChainSummary(isBest ? 'That’s your best score yet!' : `Your best is ${previousBest}.`);
    showResults();

    if (isBest) celebrate();
    Sounds.play(isBest ? 'best' : complete ? 'reward' : 'finish');
    Sounds.playVoice(isBest ? 1500 : 1000);
}

function showChainSummary(note, extraHtml = '') {
    const rows = [];
    if (words.length) {
        const byLength = [...words].sort((a, b) => b.length - a.length);
        const leastCommon = [...byLength].sort((a, b) => dictionary.get(b) - dictionary.get(a))[0];
        rows.push(['Longest word', byLength[0]]);
        // Only worth pointing out when it isn't an everyday word.
        if (dictionary.get(leastCommon) >= 2) rows.push(['Most unusual word', leastCommon]);
        rows.push(['New letters reached', chain.reached.size - 1]);
    }

    const tricky = trickiestLetter();
    const ideas = tricky ? everydayWords(tricky, 3) : [];

    summaryElement.innerHTML = `
        <p class="final-score"><strong>${chain.score}</strong> points from ${words.length} ${words.length === 1 ? 'word' : 'words'}</p>
        <p class="note">${note}</p>`;
    summaryDetailsElement.innerHTML = `
        ${extraHtml}
        <dl>${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
        ${ideas.length ? `<p>Your trickiest letter was <strong>${tricky.toUpperCase()}</strong>. Some ideas for next time: ${ideas.join(', ')}.</p>` : ''}
        <div class="summary-chain">${chainWordsHtml()}</div>`;
}

// The letter the clock ran out on, or else the one that needed the most hints or time.
function trickiestLetter() {
    if (timerEnabled && timeLeft <= 0) return chain.letter;
    const [hardest] = chain.links
        .filter(link => link.startedWith && (link.hintsUsed || link.seconds >= TRICKY_SECONDS))
        .sort((a, b) => b.hintsUsed - a.hintsUsed || b.seconds - a.seconds);
    return hardest ? hardest.startedWith : '';
}

/* Daily challenge */

// Picks up a saved Daily. Returns false if today's hasn't been started.
function resumeDaily() {
    const saved = Daily.load(dailyNumber);
    if (!saved) return false;

    chain = { ...saved, reached: new Set(saved.reached), letterShownAt: Date.now() };
    words = chain.links.map(link => link.word);
    showMessage('');
    updateChain();
    if (saved.done) {
        showDailyResult();
    }
    return true;
}

function recordDaily() {
    Daily.recordResult(dailyNumber, chain.score);
    updateHistory();
}

function endDaily() {
    showDailyResult();
    celebrate();
    Sounds.play('best');
    Sounds.playVoice(1500);
}

function showDailyResult() {
    const streak = Daily.currentStreak();
    const note = streak > 1 ? `That’s ${streak} days in a row. ` : '';
    showMessage(`Daily #${dailyNumber} complete!`);
    showChainSummary(`${note}Come back tomorrow for a new challenge!`,
        `<pre id="share-text">${Daily.shareText(dailyNumber, chain)}</pre>
        <p>🟪 new letter, ⬜ letter already reached, ⭐ bonus earned, ⚪ bonus missed</p>`);
    shareButton.textContent = 'Share result';
    showResults();
}

async function shareResult() {
    const text = Daily.shareText(dailyNumber, chain);
    // Phones and tablets have a familiar share sheet. Elsewhere, copying is quicker.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ text });
            return;
        } catch (error) {
            if (error.name === 'AbortError') return; // the player closed the share sheet
        }
    }
    try {
        await navigator.clipboard.writeText(text);
        shareButton.textContent = 'Copied!';
    } catch (error) {
        // Copying can be blocked, so select the text for the player to copy themselves.
        getSelection().selectAllChildren(byId('share-text'));
        shareButton.textContent = 'Press copy';
    }
}

/* Classic mode */

function randomRewardGap() {
    return [5, 7, 9][Math.floor(Math.random() * 3)];
}

function submitClassicWord(word) {
    if (word[0] !== seedLetter) {
        rejectWord(`Your word needs to start with ${seedLetter.toUpperCase()}.`);
        return;
    }
    if (words.includes(word)) {
        rejectWord('You already guessed that word.');
        return;
    }

    words.push(word);
    updateWordList();
    updateStats();
    showMessage('');
    wordInput.value = '';
    wordInput.focus();

    if (words.length % wordsUntilReward === 0) {
        celebrate();
        Sounds.play('reward');
        wordsUntilReward = randomRewardGap();
    } else {
        Sounds.play('word', words.length - 1);
    }
}

function endClassic() {
    showMessage('Game over!');
    showResults();
    celebrate();
    Sounds.play('finish');
    Sounds.playVoice(1000);
}

function updateWordList() {
    wordListElement.innerHTML = `<h3>Current score: ${words.length}</h3><p></p>`;
    wordListElement.querySelector('p').textContent = words.join(', ');
}

function updateStats() {
    if (!stats[seedLetter]) {
        stats[seedLetter] = { highScore: 0, currentScore: 0 };
    }
    const letterStats = stats[seedLetter];
    // Timed and untimed games aren't comparable, so each keeps its own best.
    const key = timerEnabled ? 'timedHighScore' : 'highScore';
    letterStats.currentScore = words.length;
    letterStats[key] = Math.max(letterStats[key] || 0, words.length);
    localStorage.setItem('wordGameStats', JSON.stringify(stats));
    updateHistory();
}

/* High scores */

function scoreTilesHtml(scores) {
    return scores.map(([label, score]) => `
        <div class="history-item">
            <div class="history-letter">${score || '–'}</div>
            <div class="history-score">${label}</div>
        </div>`).join('');
}

function updateHistory() {
    chainScoresElement.innerHTML = scoreTilesHtml([['20 words', chainStats.untimed], ['Timed', chainStats.timed]]);

    const daily = Daily.loadStats();
    dailyScoresElement.innerHTML = scoreTilesHtml([
        ['Best score', daily.best], ['Day streak', Daily.currentStreak()], ['Played', daily.played]]);

    const best = data => Math.max(data.highScore || 0, data.timedHighScore || 0);
    historyContainer.innerHTML = Object.entries(stats)
        .filter(([, data]) => best(data) > 0)
        .sort((a, b) => best(b[1]) - best(a[1]))
        .map(([letter, data]) => `
            <div class="history-item">
                <div class="history-letter">${letter.toUpperCase()}</div>
                ${data.highScore ? `<div class="history-score">High: ${data.highScore}</div>` : ''}
                ${data.timedHighScore ? `<div class="history-score">Timed: ${data.timedHighScore}</div>` : ''}
            </div>`).join('');
}

// Links in shared results end in #daily and open that mode.
const savedMode = location.hash === '#daily' ? 'daily' : localStorage.getItem('wordGameMode');
setMode(['chain', 'daily'].includes(savedMode) ? savedMode : 'classic');
updateHistory();
if (mode === 'classic') seedLetterInput.focus();

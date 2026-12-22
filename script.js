const byId = id => document.getElementById(id);

const overlay = byId('overlay');
const logoElement = byId('logo');
const modeInputs = document.querySelectorAll('input[name="mode"]');
const seedLetterInput = byId('seed-letter');
const startGameButton = byId('start-game');
const stopGameButton = byId('stop-game');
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
const soundToggle = byId('sound-toggle');
const chainStatusElement = byId('chain-status');
const chainWordsElement = byId('chain-words');
const chainScoresElement = byId('chain-scores');
const nextLetterElement = byId('next-letter');
const lettersElement = byId('letters');
const hintButton = byId('hint');
const hintText = byId('hint-text');
const summaryElement = byId('summary');

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

// Chain mode settings. These control how gentle the game feels.
const CHAIN_LENGTH = 20;            // words in a round without the timer
const MIN_WORD_LENGTH = 3;
const NEW_LETTER_BONUS = 5;
const TRICKY_SECONDS = 8;           // slower than this counts as a tricky letter
const SURPRISE_LETTERS = 'abcdefghilmnoprstw';
const ROUND_SECONDS = 60;           // also the most time a player can bank
const MAX_SECONDS_PER_WORD = 8;     // drops by 1 every ten words...
const MIN_SECONDS_PER_WORD = 2;     // ...but never below this

let mode = 'chain';
let playing = false;
let seedLetter = '';
let words = [];
let wordsUntilReward = 5;
let stats = JSON.parse(localStorage.getItem('wordGameStats')) || {};
let chainStats = JSON.parse(localStorage.getItem('wordGameChainStats')) || {};
let timer;
let timeLeft = ROUND_SECONDS;
let timerEnabled = false;
let chain = null;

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
function everydayWords(letter, count) {
    const found = [];
    for (let rank = 0; rank < 3 && found.length < count; rank++) {
        const options = wordGroups[rank].filter(word =>
            word.startsWith(letter) && word.length >= 4 && word.length <= 7 && !words.includes(word));
        while (options.length && found.length < count) {
            found.push(options.splice(Math.floor(Math.random() * options.length), 1)[0]);
        }
    }
    return found;
}

/* Setup */

startGameButton.addEventListener('click', () => startGame());
stopGameButton.addEventListener('click', stopGame);
playAgainButton.addEventListener('click', () => startGame(mode === 'classic' ? seedLetter : ''));
submitButton.addEventListener('click', submitWord);
hintButton.addEventListener('click', showHint);
wordInput.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) submitWord();
});
seedLetterInput.addEventListener('input', updateStartButton);
seedLetterInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !startGameButton.disabled) {
        event.preventDefault();
        startGame();
    }
});
modeInputs.forEach(input => input.addEventListener('change', () => setMode(input.value)));
soundToggle.addEventListener('change', () => Sounds.setEnabled(soundToggle.checked));
[timerToggle, soundToggle].forEach(toggle => toggle.addEventListener('keydown', event => {
    if (event.key === 'Enter') toggle.click();
}));

function setMode(newMode) {
    mode = newMode;
    localStorage.setItem('wordGameMode', mode);
    modeInputs.forEach(input => { input.checked = input.value === mode; });
    document.body.dataset.mode = mode;
    updateStartButton();
}

function isLetter(value) {
    return /^[a-z]$/i.test(value);
}

function updateStartButton() {
    // Chain mode can pick a surprise letter, so it can start with the box empty.
    const value = seedLetterInput.value;
    const ready = isLetter(value) || (mode === 'chain' && value === '');
    startGameButton.disabled = playing || !ready;
    startGameButton.classList.toggle('disabled', startGameButton.disabled);
}

function setPlaying(value) {
    playing = value;
    [...modeInputs, seedLetterInput, timerToggle].forEach(input => { input.disabled = value; });
    updateStartButton();
}

/* Running a game */

function startGame(letter = seedLetterInput.value) {
    clearInterval(timer);
    Sounds.unlock();

    seedLetter = letter.toLowerCase();
    if (!seedLetter && mode === 'chain') {
        seedLetter = SURPRISE_LETTERS[Math.floor(Math.random() * SURPRISE_LETTERS.length)];
    }
    if (!isLetter(seedLetter)) return;

    words = [];
    chain = null;
    timerEnabled = timerToggle.checked;
    timeLeft = ROUND_SECONDS;
    setPlaying(true);

    gameContainer.className = `shadow ${mode}`;
    gameContainer.style.display = 'flex';
    timerElement.style.display = 'flex';
    timerContainer.hidden = !timerEnabled;
    updateTimerDisplay();
    summaryElement.innerHTML = '';
    wordInput.value = '';
    stopGameButton.disabled = false;
    stopGameButton.textContent = mode === 'chain' ? 'Finish now' : 'Stop Game';
    overlay.classList.add('active');
    logoElement.classList.add('active');

    if (mode === 'chain') {
        startChain();
    } else {
        wordsUntilReward = randomRewardGap();
        updateWordList();
        updateStats();
        showMessage(`Add words starting with "${seedLetter.toUpperCase()}"`, 'success');
        if (timerEnabled) startTimer();
    }
    wordInput.focus();
}

function stopGame() {
    // Finishing a chain early still counts. Pressing the button again closes the results.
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
    seedLetterInput.focus();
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

function showMessage(text, type) {
    messageElement.textContent = text;
    messageElement.className = type;
}

function rejectWord(text) {
    showMessage(text, 'error');
    Sounds.play('miss');
    wordInput.focus();
    wordInput.select();
}

function submitWord() {
    if (!playing) return;
    const word = wordInput.value.toLowerCase().trim();
    if (word.length === 0) {
        showMessage('Please enter a word.', 'error');
        wordInput.focus();
        return;
    }
    if (mode === 'chain') submitChainWord(word);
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

/* Chain mode */

function startChain() {
    if (!loadDictionary()) {
        showMessage('Loading words…', 'success');
        gameContainer.classList.add('loading');
        waitForWords();
        return;
    }
    gameContainer.classList.remove('loading');
    chain = {
        letter: seedLetter === 'x' ? '' : seedLetter, // '' means any letter
        reached: new Set([seedLetter]),
        links: [],
        score: 0,
        hint: null,
        letterShownAt: Date.now(),
    };
    showMessage(chain.letter
        ? `Start with a word beginning with "${chain.letter.toUpperCase()}"`
        : 'Start with any word you like', 'success');
    updateChain();
}

function waitForWords(attempts = 0) {
    setTimeout(() => {
        if (!playing || chain || mode !== 'chain') return;
        if (window.WORDWIZ_WORDS) {
            startChain();
            wordInput.focus();
        } else if (attempts > 100) {
            showMessage('The word list didn’t load. Check your connection, then reload the page.', 'error');
        } else {
            waitForWords(attempts + 1);
        }
    }, 200);
}

function submitChainWord(word) {
    if (!chain) return;
    if (!/^[a-z]+$/.test(word)) {
        rejectWord('Use letters only, with no spaces.');
    } else if (chain.letter && word[0] !== chain.letter) {
        rejectWord(`This word needs to start with "${chain.letter.toUpperCase()}".`);
    } else if (word.length < MIN_WORD_LENGTH) {
        rejectWord(`Words need at least ${MIN_WORD_LENGTH} letters.`);
    } else if (words.includes(word)) {
        rejectWord(`You already used "${word}".`);
    } else if (!dictionary.has(word)) {
        rejectWord(`"${word}" isn’t in the word list. Try another.`);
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

    words.push(word);
    chain.links.push({ word, startedWith: chain.letter, hintsUsed, seconds: (now - chain.letterShownAt) / 1000 });
    chain.reached.add(lastLetter);
    chain.score += points + (isNewLetter ? NEW_LETTER_BONUS : 0);
    chain.letter = lastLetter === 'x' ? '' : lastLetter;
    chain.hint = null;
    chain.letterShownAt = now;

    let message = `+${points} for "${word}"`;
    if (isNewLetter) message += `, +${NEW_LETTER_BONUS} for reaching ${lastLetter.toUpperCase()}`;
    if (!chain.letter) message += '. Now use any letter!';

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
    showMessage(message, 'success');
    updateChain();

    if (!timerEnabled && words.length === CHAIN_LENGTH) {
        endChain();
    } else if (words.length % 10 === 0) {
        Sounds.play('reward');
    } else {
        Sounds.play(isNewLetter ? 'newLetter' : 'word', words.length - 1);
    }
}

function showHint() {
    if (!playing || !chain) return;
    if (!chain.hint) {
        const [word] = everydayWords(chain.letter, 1);
        if (!word) {
            hintText.textContent = 'No hints left for this letter.';
            return;
        }
        chain.hint = { word, shown: 1 };
    }
    // The first letter is already known, so every press reveals a new one.
    chain.hint.shown = Math.min(chain.hint.word.length, chain.hint.shown + 1);
    updateHint();
    Sounds.play('hint');
    wordInput.focus();
}

function updateHint() {
    if (!chain.hint) {
        hintText.textContent = '';
        hintButton.textContent = 'Hint';
        hintButton.disabled = false;
        return;
    }
    const { word, shown } = chain.hint;
    hintText.textContent = [...word.toUpperCase()].map((letter, i) => i < shown ? letter : '_').join(' ');
    hintButton.textContent = 'Another letter';
    hintButton.disabled = shown === word.length;
}

function chainWordsHtml() {
    return words.map(word =>
        `<span class="link">${word.slice(0, -1)}<b>${word.slice(-1)}</b></span>`).join('');
}

function updateChain() {
    const progress = timerEnabled
        ? `${words.length} ${words.length === 1 ? 'word' : 'words'}`
        : `Word ${Math.min(words.length + 1, CHAIN_LENGTH)} of ${CHAIN_LENGTH}`;
    chainStatusElement.innerHTML = `<span>${progress}</span><span>Score: ${chain.score}</span>`;

    chainWordsElement.innerHTML = chainWordsHtml();
    chainWordsElement.scrollTop = chainWordsElement.scrollHeight;

    nextLetterElement.textContent = chain.letter ? chain.letter.toUpperCase() : 'Any';
    nextLetterElement.setAttribute('aria-label',
        chain.letter ? `Next word starts with ${chain.letter.toUpperCase()}` : 'Next word can start with any letter');

    lettersElement.innerHTML = [...ALPHABET].map(letter =>
        `<span class="${chain.reached.has(letter) ? 'reached' : ''}">${letter.toUpperCase()}</span>`).join('');
    lettersElement.setAttribute('aria-label',
        `Letters reached: ${[...chain.reached].sort().join(', ').toUpperCase()}`);
    updateHint();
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
    showMessage(timerEnabled && timeLeft <= 0 ? 'Time’s up!' : complete ? 'Chain complete!' : 'Nice chain!', 'success');
    showChainSummary(isBest, previousBest);
    showResults();

    if (isBest) celebrate();
    Sounds.play(isBest ? 'best' : complete ? 'reward' : 'finish');
    Sounds.playVoice(isBest ? 1500 : 1000);
}

function showChainSummary(isBest, previousBest) {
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
        <p>${isBest ? 'That’s your best score yet!' : `Your best is ${previousBest}.`}</p>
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

/* Classic mode */

function randomRewardGap() {
    return [5, 7, 9][Math.floor(Math.random() * 3)];
}

function submitClassicWord(word) {
    if (word[0] !== seedLetter) {
        rejectWord(`The word must start with the letter "${seedLetter.toUpperCase()}".`);
        return;
    }
    if (words.includes(word)) {
        rejectWord('You already guessed that word.');
        return;
    }

    words.push(word);
    updateWordList();
    updateStats();
    showMessage(`Add words starting with "${seedLetter.toUpperCase()}"`, 'success');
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
    messageElement.textContent = 'Game over!';
    messageElement.className = 'game-over';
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

function updateHistory() {
    chainScoresElement.innerHTML = [['20 words', chainStats.untimed], ['Timed', chainStats.timed]]
        .map(([label, score]) => `
            <div class="history-item">
                <div class="history-letter">${score || '–'}</div>
                <div class="history-score">${label}</div>
            </div>`).join('');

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

soundToggle.checked = Sounds.isEnabled();
setMode(localStorage.getItem('wordGameMode') === 'classic' ? 'classic' : 'chain');
updateHistory();
seedLetterInput.focus();

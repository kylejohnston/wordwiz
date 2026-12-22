// Soft mallet-style sounds, synthesised so they play instantly.
// Pitches stay between roughly 170 and 1050 Hz, which is comfortable and easy to hear.
const Sounds = (() => {
    // Two octaves of C major pentatonic. Any two of these notes sound good together.
    const SCALE = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99, 880.00];

    let enabled = localStorage.getItem('wordGameSound') !== 'off';
    let context;
    let output;

    // Browsers only allow audio after a tap or key press, so call this from one.
    function unlock() {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!enabled || !AudioContextClass) return;
        if (!context) {
            context = new AudioContextClass();
            output = connectOutput(context);
        }
        if (context.state !== 'running') context.resume().catch(() => {});
    }

    function connectOutput(ctx) {
        const master = ctx.createGain();
        master.gain.value = 0.6;
        master.connect(ctx.destination);
        return master;
    }

    function note(ctx, out, frequency, delay, { length = 0.6, volume = 0.5 } = {}) {
        const start = ctx.currentTime + delay;
        // A quiet, quickly fading overtone gives the "tap" of a wooden bar.
        [[1, volume, length], [4, volume * 0.12, length * 0.2]].forEach(([multiple, peak, duration]) => {
            const oscillator = ctx.createOscillator();
            const envelope = ctx.createGain();
            oscillator.frequency.value = frequency * multiple;
            envelope.gain.setValueAtTime(0, start);
            envelope.gain.linearRampToValueAtTime(peak, start + 0.008);
            envelope.gain.exponentialRampToValueAtTime(0.001, start + duration);
            oscillator.connect(envelope);
            envelope.connect(out);
            oscillator.start(start);
            oscillator.stop(start + duration + 0.02);
        });
    }

    const patterns = {
        // Climbs one step per word, starting over every ten words.
        word: (n, step = 0) => n(SCALE[step % SCALE.length], 0),
        newLetter: (n, step = 0) => {
            const index = step % SCALE.length;
            n(SCALE[index], 0);
            n(SCALE[Math.min(index + 2, SCALE.length - 1)], 0.11);
        },
        miss: n => {
            n(220.00, 0, { length: 0.25, volume: 0.3 });
            n(174.61, 0.12, { length: 0.35, volume: 0.3 });
        },
        hint: n => n(392.00, 0, { length: 0.35, volume: 0.25 }),
        tick: n => n(329.63, 0, { length: 0.12, volume: 0.2 }),
        reward: n => [392.00, 523.25, 659.25].forEach((f, i) => n(f, i * 0.1)),
        finish: n => [523.25, 392.00, 329.63, 261.63].forEach((f, i) => n(f, i * 0.16, { length: 0.9, volume: 0.4 })),
        best: n => {
            [261.63, 329.63, 392.00, 523.25, 659.25].forEach((f, i) => n(f, i * 0.11, { volume: 0.4 }));
            [523.25, 659.25, 783.99, 1046.50].forEach(f => n(f, 0.62, { length: 1.4, volume: 0.22 }));
        }
    };

    function play(name, ...args) {
        if (!enabled || !context) return;
        patterns[name]((...noteArgs) => note(context, output, ...noteArgs), ...args);
    }

    function playVoice(delay) {
        if (!enabled) return;
        setTimeout(() => {
            if (!enabled) return;
            const audio = new Audio('media/good-game-liam.mp3');
            audio.volume = 0.5;
            audio.play().catch(error => console.error('Error playing audio:', error));
        }, delay);
    }

    function setEnabled(value) {
        enabled = value;
        localStorage.setItem('wordGameSound', enabled ? 'on' : 'off');
        if (enabled) {
            unlock();
            play('word', 4);
        } else if (context) {
            context.suspend().catch(() => {});
        }
    }

    return { unlock, play, playVoice, setEnabled, isEnabled: () => enabled, patterns, note, connectOutput };
})();

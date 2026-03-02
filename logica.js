const boardElement      = document.getElementById('board');
const mineCounterEl     = document.getElementById('mine-counter');
const timerEl           = document.getElementById('timer');
const resetBtn          = document.getElementById('reset-btn');
const restartBtn        = document.getElementById('restart-btn');
const difficultySelect  = document.getElementById('difficulty');
const flagModeBtn       = document.getElementById('flag-mode-btn');
const flagLabel         = document.getElementById('flag-label');
const settingsBtn       = document.getElementById('settings-btn');
const settingsModal     = document.getElementById('settings-modal');
const closeSettingsBtn  = document.getElementById('close-settings');
const applySettingsBtn  = document.getElementById('apply-settings');
const cancelSettingsBtn = document.getElementById('cancel-settings');
const soundToggle       = document.getElementById('sound-toggle');
const questionToggle    = document.getElementById('question-toggle');
const themeClassic      = document.getElementById('theme-classic');
const themeDark         = document.getElementById('theme-dark');
const resultOverlay     = document.getElementById('result-overlay');
const resultEmoji       = document.getElementById('result-emoji');
const resultTitle       = document.getElementById('result-title');
const resultStats       = document.getElementById('result-stats');
const playAgainBtn      = document.getElementById('play-again-btn');

let board        = [];
let rows         = 9;
let cols         = 9;
let minesCount   = 10;
let minesSet     = new Set();  // Set of "r-c" strings
let flagsPlaced  = 0;
let gameOver     = false;
let isFirstClick = true;
let flagMode     = false;

// Timer
let timerInterval  = null;
let timerStartTime = 0;
let secondsElapsed = 0;

let settings = {
    sound:         true,
    questionMarks: false,
    theme:         'classic'
};

const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

function getAudioCtx() {
    if (!audioCtx) audioCtx = new AudioCtx();
    return audioCtx;
}

function playSound(type) {
    if (!settings.sound) return;
    try {
        const ctx = getAudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (type === 'reveal') {
            osc.frequency.setValueAtTime(440, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.07);
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.12);
        } else if (type === 'flag') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(330, ctx.currentTime);
            gain.gain.setValueAtTime(0.06, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.1);
        } else if (type === 'win') {
            const notes = [523, 659, 784, 1047];
            notes.forEach((freq, i) => {
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.connect(g); g.connect(ctx.destination);
                o.frequency.value = freq;
                g.gain.setValueAtTime(0.1, ctx.currentTime + i * 0.12);
                g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.25);
                o.start(ctx.currentTime + i * 0.12);
                o.stop(ctx.currentTime + i * 0.12 + 0.25);
            });
        } else if (type === 'lose') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(220, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.4);
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
            osc.start(ctx.currentTime);
            osc.stop(ctx.currentTime + 0.4);
        }
    } catch (e) { /* audio not available */ }
}

function startTimer() {
    stopTimer();
    secondsElapsed = 0;
    timerStartTime = Date.now();
    timerEl.innerText = '000';
    timerInterval = setInterval(() => {
        secondsElapsed = Math.min(Math.floor((Date.now() - timerStartTime) / 1000), 999);
        timerEl.innerText = secondsElapsed.toString().padStart(3, '0');
    }, 500); 
}

function stopTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

// ── Difficulty ──────────────────────────────────────────────
function setDifficulty() {
    const mode = difficultySelect.value;
    if      (mode === 'easy')   { rows = 9;  cols = 9;  minesCount = 10; }
    else if (mode === 'medium') { rows = 16; cols = 16; minesCount = 40; }
    else if (mode === 'hard')   { rows = 16; cols = 30; minesCount = 99; }
}

function initGame() {
    stopTimer();
    setDifficulty();

    boardElement.style.gridTemplateColumns = `repeat(${cols}, 30px)`;
    boardElement.innerHTML = '';
    board        = [];
    minesSet     = new Set();
    flagsPlaced  = 0;
    gameOver     = false;
    isFirstClick = true;
    secondsElapsed = 0;

    updateMineCounter();
    timerEl.innerText = '000';
    resetBtn.textContent = '😀';

    resultOverlay.classList.remove('active');

    // Build grid
    for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) {
            const cell = document.createElement('div');
            cell.id = `${r}-${c}`;
            cell.classList.add('cell');
            cell.addEventListener('click', onCellClick);
            cell.addEventListener('contextmenu', onCellRightClick);
            boardElement.appendChild(cell);
            row.push(cell);
        }
        board.push(row);
    }
}

function generateMines(firstR, firstC) {
    // Safe zone: 3x3 around first click
    const safeZone = new Set();
    for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
            safeZone.add(`${firstR + i}-${firstC + j}`);

    while (minesSet.size < minesCount) {
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const id = `${r}-${c}`;
        if (!safeZone.has(id)) minesSet.add(id);
    }
}

function onCellClick(e) {
    if (gameOver) return;
    const cell = e.currentTarget;

    // Flag mode (mobile)
    if (flagMode) {
        cycleFlag(cell);
        return;
    }

    if (cell.classList.contains('revealed') || cell.classList.contains('flagged')) return;

    const [r, c] = getCellCoords(cell);

    if (isFirstClick) {
        generateMines(r, c);
        isFirstClick = false;
        startTimer();
    }

    if (minesSet.has(cell.id)) {
        triggerGameOver(cell);
        return;
    }

    revealCell(r, c);
    playSound('reveal');
    checkWin();
}

function onCellRightClick(e) {
    e.preventDefault();
    if (gameOver) return;
    const cell = e.currentTarget;
    if (cell.classList.contains('revealed')) return;
    cycleFlag(cell);
}

function cycleFlag(cell) {
    if (cell.classList.contains('revealed')) return;

    if (!cell.classList.contains('flagged') && !cell.classList.contains('question')) {
        if (flagsPlaced >= minesCount) return;
        cell.classList.add('flagged');
        cell.textContent = '🚩';
        flagsPlaced++;
        playSound('flag');

    } else if (cell.classList.contains('flagged')) {
        cell.classList.remove('flagged');
        flagsPlaced--;
        if (settings.questionMarks) {
            cell.classList.add('question');
            cell.textContent = '❓';
        } else {
            cell.textContent = '';
        }
        playSound('flag');

    } else if (cell.classList.contains('question')) {
        // Question → Empty
        cell.classList.remove('question');
        cell.textContent = '';
    }

    updateMineCounter();
}

function revealCell(r, c) {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return;
    const cell = board[r][c];
    if (!cell || cell.classList.contains('revealed') || cell.classList.contains('flagged')) return;

    // Remove question mark if present
    if (cell.classList.contains('question')) cell.classList.remove('question');

    cell.classList.add('revealed');
    const adjacent = countAdjacentMines(r, c);

    if (adjacent > 0) {
        cell.textContent = adjacent;
        cell.setAttribute('data-mines', adjacent);
    } else {
        cell.textContent = '';
        // Expand to all 8 neighbors
        for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++)
                if (dr !== 0 || dc !== 0)
                    revealCell(r + dr, c + dc);
    }
}

function countAdjacentMines(r, c) {
    let count = 0;
    for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++)
            if (minesSet.has(`${r + dr}-${c + dc}`)) count++;
    return count;
}

function countAdjacentFlags(r, c) {
    let count = 0;
    for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
            if (board[nr][nc].classList.contains('flagged')) count++;
        }
    return count;
}

boardElement.addEventListener('dblclick', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || !cell.classList.contains('revealed')) return;
    if (gameOver) return;
    const [r, c] = getCellCoords(cell);
    const mineNum = parseInt(cell.getAttribute('data-mines') || '0');
    if (mineNum === 0) return;
    if (countAdjacentFlags(r, c) === mineNum) {
        // Reveal all non-flagged neighbors
        let hitMine = false;
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                if (dr === 0 && dc === 0) continue;
                const nr = r + dr, nc = c + dc;
                if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
                const neighbor = board[nr][nc];
                if (!neighbor.classList.contains('revealed') && !neighbor.classList.contains('flagged')) {
                    if (minesSet.has(neighbor.id)) {
                        hitMine = true;
                        triggerGameOver(neighbor);
                        break;
                    } else {
                        revealCell(nr, nc);
                    }
                }
            }
            if (hitMine) break;
        }
        if (!hitMine) {
            playSound('reveal');
            checkWin();
        }
    }
});

function triggerGameOver(hitCell) {
    gameOver = true;
    stopTimer();
    playSound('lose');
    resetBtn.textContent = '😵';

    // Highlight the clicked mine
    hitCell.classList.add('mine-hit');
    hitCell.textContent = '💣';
    hitCell.classList.add('revealed');

    let delay = 0;
    minesSet.forEach(id => {
        if (id === hitCell.id) return;
        setTimeout(() => {
            const cell = document.getElementById(id);
            if (!cell) return;
            if (!cell.classList.contains('flagged')) {
                cell.textContent = '💣';
                cell.classList.add('revealed');
            }
        }, delay += 30);
    });

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const cell = board[r][c];
            if (cell.classList.contains('flagged') && !minesSet.has(cell.id)) {
                cell.textContent = '❌';
                cell.classList.add('mine-wrong', 'revealed');
            }
        }
    }

    // Show result after stagger finishes
    const totalDelay = Math.min(minesCount * 30, 1500) + 300;
    setTimeout(() => showResult(false), totalDelay);
}

function checkWin() {
    let revealedCount = 0;
    for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++)
            if (board[r][c].classList.contains('revealed')) revealedCount++;

    if (revealedCount === rows * cols - minesCount) {
        gameOver = true;
        stopTimer();
        playSound('win');
        resetBtn.textContent = '😎';

        minesSet.forEach(id => {
            const cell = document.getElementById(id);
            if (cell && !cell.classList.contains('flagged')) {
                cell.textContent = '🚩';
                cell.classList.add('flagged');
            }
        });
        mineCounterEl.textContent = '000';

        setTimeout(() => showResult(true), 600);
    }
}

function showResult(won) {
    resultEmoji.textContent = won ? '😎' : '😵';
    resultTitle.textContent = won ? '¡GANASTE!' : '¡BOOM!';
    const timeStr = secondsElapsed.toString().padStart(3, '0');
    resultStats.textContent = won
        ? `Tiempo: ${timeStr}s · Dificultad: ${difficultySelect.options[difficultySelect.selectedIndex].text.split(' ')[0]}`
        : `Tiempo: ${timeStr}s · ¡Inténtalo de nuevo!`;
    resultOverlay.classList.add('active');
}

function getCellCoords(cell) {
    const parts = cell.id.split('-');
    return [parseInt(parts[0]), parseInt(parts[1])];
}

function updateMineCounter() {
    const remaining = minesCount - flagsPlaced;
    mineCounterEl.textContent = remaining.toString().padStart(3, '0');
}

flagModeBtn.addEventListener('click', () => {
    flagMode = !flagMode;
    if (flagMode) {
        flagModeBtn.classList.add('flag-mode-active');
        flagLabel.textContent = 'FLAG ON';
    } else {
        flagModeBtn.classList.remove('flag-mode-active');
        flagLabel.textContent = 'FLAG OFF';
    }
});

let tempSettings = {};

settingsBtn.addEventListener('click', () => {
    tempSettings = { ...settings };
    syncModalToSettings(tempSettings);
    settingsModal.classList.add('active');
});

function closeModal() {
    settingsModal.classList.remove('active');
}

closeSettingsBtn.addEventListener('click', closeModal);
cancelSettingsBtn.addEventListener('click', closeModal);

settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) closeModal();
});

applySettingsBtn.addEventListener('click', () => {
    settings = { ...tempSettings };
    saveSettings();
    applyTheme(settings.theme);
    closeModal();
});

soundToggle.addEventListener('click', () => {
    tempSettings.sound = tempSettings.sound === true ? false : true;
    soundToggle.dataset.on = tempSettings.sound;
});

questionToggle.addEventListener('click', () => {
    tempSettings.questionMarks = !tempSettings.questionMarks;
    questionToggle.dataset.on = tempSettings.questionMarks;
});

[themeClassic, themeDark].forEach(el => {
    el.addEventListener('click', () => {
        tempSettings.theme = el.dataset.theme;
        themeClassic.classList.toggle('active', tempSettings.theme === 'classic');
        themeDark.classList.toggle('active', tempSettings.theme === 'dark');
    });
});

function syncModalToSettings(s) {
    soundToggle.dataset.on    = s.sound;
    questionToggle.dataset.on = s.questionMarks;
    themeClassic.classList.toggle('active', s.theme === 'classic');
    themeDark.classList.toggle('active', s.theme === 'dark');
}

function applyTheme(theme) {
    document.body.classList.toggle('theme-dark', theme === 'dark');
}

function saveSettings() {
    try { localStorage.setItem('buscaminas_settings', JSON.stringify(settings)); } catch(e) {}
}

function loadSettings() {
    try {
        const s = JSON.parse(localStorage.getItem('buscaminas_settings'));
        if (s) settings = { ...settings, ...s };
    } catch(e) {}
}

resetBtn.addEventListener('click', initGame);
restartBtn.addEventListener('click', initGame);
difficultySelect.addEventListener('change', initGame);
playAgainBtn.addEventListener('click', () => {
    resultOverlay.classList.remove('active');
    initGame();
});

boardElement.addEventListener('contextmenu', e => e.preventDefault());

loadSettings();
applyTheme(settings.theme);
initGame();
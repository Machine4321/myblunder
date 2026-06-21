// Global Error Handler for UI diagnostics
window.onerror = function(message, source, lineno, colno, error) {
    const errorEl = document.getElementById('feedback-message');
    if (errorEl) {
        errorEl.textContent = `JS Error: ${message} (Line ${lineno})`;
        errorEl.className = 'feedback-msg error';
        errorEl.classList.remove('hidden');
    }
    console.error(error);
    return false;
};

// State Variables
let username = '';
let puzzles = [];
let currentPuzzle = null;
let selectedSquare = null;
let wrongAttempts = 0;
let activeTab = 'due'; // 'due' or 'all'
let chessGame = new Chess();

// DOM Elements
const usernameInput = document.getElementById('lichess-username');
const activeUserBadge = document.getElementById('active-user-badge');
const activeUsernameEl = document.getElementById('active-username');
const fetchBtn = document.getElementById('btn-fetch');
const limitSlider = document.getElementById('games-limit');
const limitVal = document.getElementById('limit-val');
const progressContainer = document.getElementById('fetch-progress-container');
const progressStatus = document.getElementById('fetch-status');
const progressPercentage = document.getElementById('fetch-percentage');
const progressBar = document.getElementById('fetch-progress-bar');

const statDue = document.getElementById('stat-due');
const statTotal = document.getElementById('stat-total');
const statMastered = document.getElementById('stat-mastered');

const gameMetaHeader = document.getElementById('game-meta-header');
const gamePlayers = document.getElementById('game-players');
const gameLichessLink = document.getElementById('game-lichess-link');

const boardDiv = document.getElementById('board');
const instructionText = document.getElementById('puzzle-instruction');
const feedbackMsg = document.getElementById('feedback-message');
const welcomeInfo = document.getElementById('welcome-info');

const trainingControls = document.getElementById('training-controls');
const reviewControls = document.getElementById('review-controls');
const btnHint = document.getElementById('btn-hint');
const btnSolution = document.getElementById('btn-solution');
const btnSkip = document.getElementById('btn-skip');

const tabDueBtn = document.querySelector('[data-tab="due"]');
const tabAllBtn = document.querySelector('[data-tab="all"]');
const tabDueContent = document.getElementById('tab-due-content');
const tabAllContent = document.getElementById('tab-all-content');
const duePuzzleList = document.getElementById('due-puzzle-list');
const allPuzzleList = document.getElementById('all-puzzle-list');
const themeToggleBtn = document.getElementById('theme-toggle');
const resetDbBtn = document.getElementById('btn-reset-db');

// Initialize Application
function init() {
    // Load data from localStorage
    username = localStorage.getItem('blunder_username') || '';
    usernameInput.value = username;
    
    try {
        puzzles = JSON.parse(localStorage.getItem('blunder_puzzles')) || [];
    } catch (e) {
        console.error("Error parsing localStorage puzzles:", e);
        puzzles = [];
    }

    // Set slider value indicator
    limitSlider.addEventListener('input', (e) => {
        limitVal.textContent = e.target.value;
    });

    // Wire up events
    fetchBtn.addEventListener('click', handleFetch);
    usernameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            handleFetch();
        }
    });
    btnHint.addEventListener('click', handleHint);
    btnSolution.addEventListener('click', handleSolution);
    btnSkip.addEventListener('click', handleSkip);
    themeToggleBtn.addEventListener('click', toggleTheme);
    if (resetDbBtn) resetDbBtn.addEventListener('click', handleResetDb);

    // Setup Rating buttons
    document.querySelectorAll('.btn-rate').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const rating = parseInt(e.currentTarget.getAttribute('data-rating'));
            submitReview(rating);
        });
    });

    // Setup Tabs
    tabDueBtn.addEventListener('click', () => switchTab('due'));
    tabAllBtn.addEventListener('click', () => switchTab('all'));

    // Apply saved theme (dark default)
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeIcon(savedTheme);

    // Initialize Lucide Icons
    lucide.createIcons();

    // Render stats and lists
    updateUI();

    // Load first due puzzle if available
    loadNextDuePuzzle();
}

// Theme Toggle
function toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    updateThemeIcon(newTheme);
}

// Reset Database
function handleResetDb() {
    if (confirm("Are you sure you want to clear your entire blunder database? This cannot be undone.")) {
        puzzles = [];
        localStorage.removeItem('blunder_puzzles');
        localStorage.removeItem('blunder_username');
        username = '';
        usernameInput.value = '';
        updateUI();
        loadNextDuePuzzle();
        showFeedback("Database cleared.", "info");
    }
}

function updateThemeIcon(theme) {
    const sunIcon = document.getElementById('theme-icon-sun');
    const moonIcon = document.getElementById('theme-icon-moon');
    if (theme === 'dark') {
        sunIcon.classList.add('hidden');
        moonIcon.classList.remove('hidden');
    } else {
        sunIcon.classList.remove('hidden');
        moonIcon.classList.add('hidden');
    }
}

// Switch Tabs
function switchTab(tab) {
    activeTab = tab;
    if (tab === 'due') {
        tabDueBtn.classList.add('active');
        tabAllBtn.classList.remove('active');
        tabDueContent.classList.remove('hidden');
        tabAllContent.classList.add('hidden');
    } else {
        tabDueBtn.classList.remove('active');
        tabAllBtn.classList.add('active');
        tabDueContent.classList.add('hidden');
        tabAllContent.classList.remove('hidden');
    }
    renderLists();
}

// Fetch Games from Lichess
async function handleFetch() {
    const enteredUsername = usernameInput.value.trim();
    if (!enteredUsername) {
        showFeedback("Please enter a Lichess username.", "error");
        return;
    }

    // Auto-reset database if switching to a different user name
    const currentStoredUser = localStorage.getItem('blunder_username') || '';
    const hasExistingPuzzles = puzzles.length > 0;
    if (hasExistingPuzzles && currentStoredUser && enteredUsername.toLowerCase() !== currentStoredUser.toLowerCase()) {
        const confirmSwitch = confirm(`Switching from player "${currentStoredUser}" to "${enteredUsername}". This will clear all stored puzzles for "${currentStoredUser}". Proceed?`);
        if (!confirmSwitch) {
            return;
        }
        
        // Reset state immediately and sync to localStorage
        puzzles = [];
        localStorage.removeItem('blunder_puzzles');
        localStorage.setItem('blunder_username', enteredUsername);
        username = enteredUsername;
        
        // Immediately refresh the UI to show empty state and clear board
        updateUI();
        loadNextDuePuzzle();
    } else {
        username = enteredUsername;
        localStorage.setItem('blunder_username', username);
    }
    
    const limit = parseInt(limitSlider.value);
    
    // UI state for loading
    fetchBtn.disabled = true;
    fetchBtn.innerHTML = `<i data-lucide="loader" class="animate-spin"></i> <span>Scanning...</span>`;
    lucide.createIcons();
    
    progressContainer.classList.remove('hidden');
    updateProgress("Connecting to Lichess...", 10);

    try {
        const url = `https://lichess.org/api/games/user/${username}?max=${limit}&evals=true&analysed=true&perfType=bullet,blitz,rapid,classical`;
        
        const response = await fetch(url, {
            headers: { 'Accept': 'application/x-ndjson' }
        });

        if (!response.ok) {
            throw new Error(`Lichess API returned status: ${response.status}`);
        }

        updateProgress("Reading games stream...", 30);
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let gamesProcessed = 0;
        let newBlundersCount = 0;

        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop(); // Keep the unfinished last line in buffer

            for (const line of lines) {
                if (line.trim()) {
                    try {
                        const game = JSON.parse(line);
                        gamesProcessed++;
                        const found = detectAndSaveBlunders(game);
                        newBlundersCount += found;
                        
                        // Update progress bar dynamically
                        const progress = Math.min(30 + Math.round((gamesProcessed / limit) * 60), 90);
                        updateProgress(`Processing game ${gamesProcessed}...`, progress);
                    } catch (e) {
                        console.error("Error parsing game JSON line:", e);
                    }
                }
            }
        }

        // Process any remaining data in the buffer
        if (buffer.trim()) {
            try {
                const game = JSON.parse(buffer);
                const found = detectAndSaveBlunders(game);
                newBlundersCount += found;
            } catch (e) {
                console.error("Error parsing remaining game buffer:", e);
            }
        }

        updateProgress("Done!", 100);
        
        if (newBlundersCount === 0) {
            showFeedback(`Processed ${gamesProcessed} games, but found 0 blunders. Make sure this Lichess account has played standard games that have computer analysis (evaluations) enabled on Lichess!`, "info");
        } else {
            showFeedback(`Scan complete! Processed ${gamesProcessed} games and found ${newBlundersCount} new blunder puzzles.`, "success");
        }
        
        // Save puzzles database
        localStorage.setItem('blunder_puzzles', JSON.stringify(puzzles));

        // Refresh UI
        updateUI();
        loadNextDuePuzzle();

    } catch (error) {
        console.error("Fetch failed:", error);
        showFeedback(`Failed to fetch: ${error.message}. Make sure the user has analyzed games.`, "error");
    } finally {
        // Reset fetch button
        fetchBtn.disabled = false;
        fetchBtn.innerHTML = `<i data-lucide="search"></i> <span>Fetch</span>`;
        lucide.createIcons();
        
        // Hide progress after 3 seconds
        setTimeout(() => {
            progressContainer.classList.add('hidden');
        }, 3000);
    }
}

function updateProgress(status, percentage) {
    progressStatus.textContent = status;
    progressPercentage.textContent = `${percentage}%`;
    progressBar.style.width = `${percentage}%`;
}

// Blunder Detection Engine
function detectAndSaveBlunders(game) {
    if (game.variant && game.variant !== 'standard') return 0;
    if (!game.analysis || !game.moves) return 0;

    const movesArray = game.moves.split(' ');
    
    // Determine player's color
    let myColor = '';
    if (game.players.white.user && game.players.white.user.id.toLowerCase() === username.toLowerCase()) {
        myColor = 'white';
    } else if (game.players.black.user && game.players.black.user.id.toLowerCase() === username.toLowerCase()) {
        myColor = 'black';
    } else {
        return 0; // User is not in this game
    }

    let foundCount = 0;
    const tempGame = new Chess();

    // Iterate through all moves to find blunders
    for (let i = 0; i < movesArray.length; i++) {
        const move = movesArray[i];
        
        // Check if it's our move
        const isMyMove = (myColor === 'white' && i % 2 === 0) || (myColor === 'black' && i % 2 === 1);
        
        if (isMyMove && game.analysis[i] && game.analysis[i].judgment) {
            const judgment = game.analysis[i].judgment;
            
            // Check if it was flagged as a Blunder
            if (judgment.name === 'Blunder') {
                const fenBefore = tempGame.fen();
                const blunderMove = move;
                const bestMove = game.analysis[i].best;

                // Unique ID for the puzzle
                const puzzleId = `${game.id}_${i}`;

                // Check if we already have this puzzle
                const exists = puzzles.some(p => p.id === puzzleId);
                if (!exists && bestMove) {
                    const opponent = myColor === 'white' ? game.players.black : game.players.white;
                    const me = myColor === 'white' ? game.players.white : game.players.black;
                    
                    const newPuzzle = {
                        id: puzzleId,
                        gameId: game.id,
                        username: username,
                        color: myColor,
                        fen: fenBefore,
                        movesPlayed: movesArray.slice(0, i).join(' '),
                        blunderMove: blunderMove,
                        bestMove: bestMove,
                        opponent: opponent.user ? opponent.user.name : "Anonymous",
                        opponentRating: opponent.rating || 1500,
                        myRating: me.rating || 1500,
                        date: new Date(game.createdAt).toISOString().split('T')[0],
                        // SM-2 Spaced Repetition initial state
                        interval: 0,
                        reps: 0,
                        efactor: 2.5,
                        nextReviewDate: 0 // Due immediately
                    };
                    puzzles.push(newPuzzle);
                    foundCount++;
                }
            }
        }

        // Apply the move to keep board state accurate
        const valid = tempGame.move(move);
        if (!valid) {
            // If moves list contains something invalid or cannot be parsed, stop game processing
            break;
        }
    }

    return foundCount;
}

// SM-2 Spaced Repetition Scheduling
function submitReview(rating) {
    if (!currentPuzzle) return;

    // SM-2 Calculations
    let q = rating; // 1 (Hard), 3 (Medium), 5 (Easy)
    
    // Adjust rating based on wrong attempts
    if (wrongAttempts > 0 && q > 1) {
        q = Math.max(1, q - 2); // Penalize rating for wrong attempts
    }

    let interval = currentPuzzle.interval || 0;
    let reps = currentPuzzle.reps || 0;
    let efactor = currentPuzzle.efactor || 2.5;

    if (q < 3) {
        reps = 0;
        interval = 1; // Review tomorrow
    } else {
        if (reps === 0) {
            interval = 1;
        } else if (reps === 1) {
            interval = 4; // 4 days instead of 6 for chess puzzles to reinforce early
        } else {
            interval = Math.round(interval * efactor);
        }
        reps++;
    }

    // Update E-factor: EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
    efactor = efactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    if (efactor < 1.3) efactor = 1.3;

    // Save puzzle update
    const index = puzzles.findIndex(p => p.id === currentPuzzle.id);
    if (index !== -1) {
        puzzles[index].interval = interval;
        puzzles[index].reps = reps;
        puzzles[index].efactor = efactor;
        // set next review date
        puzzles[index].nextReviewDate = Date.now() + (interval * 24 * 60 * 60 * 1000);
    }

    localStorage.setItem('blunder_puzzles', JSON.stringify(puzzles));
    showFeedback(`Review saved! Next practice in ${interval} day(s).`, "success");
    
    // Update stats and schedules
    updateUI();

    // Clear board highlights & load next puzzle after a short delay
    setTimeout(() => {
        loadNextDuePuzzle();
    }, 1200);
}

// Load next puzzle from the due queue
function loadNextDuePuzzle() {
    selectedSquare = null;
    wrongAttempts = 0;
    reviewControls.classList.add('hidden');

    const due = getDuePuzzles();
    if (due.length > 0) {
        loadPuzzle(due[0]);
    } else {
        // No puzzles due
        currentPuzzle = null;
        chessGame.load("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
        renderBoard(); // Render starting chessboard
        gameMetaHeader.classList.add('hidden');
        trainingControls.classList.add('hidden');
        if (welcomeInfo) welcomeInfo.classList.remove('hidden');
        instructionText.innerHTML = puzzles.length === 0 
            ? "Enter your Lichess username on the left to scan for blunders and start training!"
            : `<i data-lucide="check-circle" style="color: var(--success); width: 2rem; height: 2rem; display: block; margin: 0 auto 0.5rem;"></i> <strong>Great job!</strong> All caught up. No blunders due for review today.`;
        lucide.createIcons();
    }
}

function getDuePuzzles() {
    const now = Date.now();
    return puzzles.filter(p => p.nextReviewDate <= now)
                  .sort((a, b) => a.nextReviewDate - b.nextReviewDate);
}

// Load a specific puzzle onto the board
function loadPuzzle(puzzle) {
    currentPuzzle = puzzle;
    wrongAttempts = 0;
    feedbackMsg.classList.add('hidden');
    if (welcomeInfo) welcomeInfo.classList.add('hidden');
    
    // Set chess.js game state
    chessGame.load(puzzle.fen);

    // Render game metadata
    gameMetaHeader.classList.remove('hidden');
    
    // Format players info
    const meName = username;
    const oppName = puzzle.opponent;
    const whiteName = puzzle.color === 'white' ? meName : oppName;
    const whiteRating = puzzle.color === 'white' ? puzzle.myRating : puzzle.opponentRating;
    const blackName = puzzle.color === 'black' ? meName : oppName;
    const blackRating = puzzle.color === 'black' ? puzzle.myRating : puzzle.opponentRating;

    gamePlayers.innerHTML = `
        <span class="player white-player">${whiteName} (${whiteRating})</span>
        <span class="vs">vs</span>
        <span class="player black-player">${blackName} (${blackRating})</span>
    `;
    
    gameLichessLink.href = `https://lichess.org/${puzzle.gameId}`;

    // Prompt instructions
    instructionText.innerHTML = `In this position, you played <strong style="color: var(--danger); text-decoration: line-through;">${puzzle.blunderMove}</strong>.<br>Find the best move!`;

    // Render chessboard oriented from user perspective
    renderBoard();

    // Show controls
    trainingControls.classList.remove('hidden');
    reviewControls.classList.add('hidden');
}

// Render Chessboard UI
function renderBoard() {
    boardDiv.innerHTML = '';
    const orientation = currentPuzzle ? currentPuzzle.color : 'white';
    const position = chessGame.board();

    // Clean highlight classes from wrapper coords
    const boardWrapper = document.querySelector('.chessboard-wrapper');
    if (orientation === 'black') {
        boardWrapper.classList.add('black-perspective');
    } else {
        boardWrapper.classList.remove('black-perspective');
    }

    // Set coordinate lines based on orientation
    const yCoords = document.querySelector('.left-coords');
    const xCoords = document.querySelector('.bottom-coords');
    
    const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

    if (orientation === 'black') {
        ranks.reverse();
        files.reverse();
    }

    yCoords.innerHTML = ranks.map(r => `<span>${r}</span>`).join('');
    xCoords.innerHTML = files.map(f => `<span>${f}</span>`).join('');

    // Generate squares
    for (let r = 0; r < 8; r++) {
        const rankIndex = orientation === 'black' ? 7 - r : r;
        
        for (let f = 0; f < 8; f++) {
            const fileIndex = orientation === 'black' ? 7 - f : f;
            
            const squareName = `${String.fromCharCode(97 + fileIndex)}${8 - rankIndex}`;
            const isLight = (rankIndex + fileIndex) % 2 === 0;
            const squareColor = isLight ? 'light' : 'dark';

            const squareEl = document.createElement('div');
            squareEl.classList.add('square', squareColor);
            squareEl.setAttribute('data-square', squareName);

            // Fetch piece details
            const piece = position[rankIndex][fileIndex];
            if (piece) {
                const pieceEl = document.createElement('div');
                pieceEl.classList.add('piece');
                
                // Lichess piece SVGs
                const colorCode = piece.color; // 'w' or 'b'
                const typeCode = piece.type.toUpperCase();
                pieceEl.style.backgroundImage = `url('https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/cburnett/${colorCode}${typeCode}.svg')`;
                pieceEl.setAttribute('draggable', 'true');
                
                // HTML5 Drag & Drop start
                pieceEl.addEventListener('dragstart', (e) => {
                    if (!currentPuzzle) {
                        e.preventDefault();
                        return;
                    }
                    e.dataTransfer.setData('text/plain', squareName);
                    selectedSquare = squareName;
                    highlightSquare(squareName, 'selected');
                    showLegalMoves(squareName);
                });

                pieceEl.addEventListener('dragend', () => {
                    clearHighlights();
                });

                squareEl.appendChild(pieceEl);
            }

            // Click listener for click-to-move
            squareEl.addEventListener('click', () => handleSquareClick(squareName));

            // Drag over
            squareEl.addEventListener('dragover', (e) => {
                e.preventDefault();
            });

            // Drop
            squareEl.addEventListener('drop', (e) => {
                e.preventDefault();
                const fromSquare = e.dataTransfer.getData('text/plain');
                executeMove(fromSquare, squareName);
            });

            boardDiv.appendChild(squareEl);
        }
    }
}

// Handle Click-to-Move
function handleSquareClick(squareName) {
    if (!currentPuzzle) return;

    const piece = chessGame.get(squareName);

    if (selectedSquare === null) {
        // First click: select piece (must be of user's color)
        if (piece && piece.color === currentPuzzle.color[0]) {
            selectedSquare = squareName;
            clearHighlights();
            highlightSquare(squareName, 'selected');
            showLegalMoves(squareName);
        }
    } else {
        // Second click: attempt move
        if (selectedSquare === squareName) {
            // Clicking selected piece again deselects it
            selectedSquare = null;
            clearHighlights();
        } else if (piece && piece.color === currentPuzzle.color[0]) {
            // Clicking another of our own pieces changes selection
            selectedSquare = squareName;
            clearHighlights();
            highlightSquare(squareName, 'selected');
            showLegalMoves(squareName);
        } else {
            // Clicked target square: try to move
            executeMove(selectedSquare, squareName);
            selectedSquare = null;
        }
    }
}

// Show Legal Moves on Chessboard
function showLegalMoves(squareName) {
    const moves = chessGame.moves({ square: squareName, verbose: true });
    
    moves.forEach(m => {
        const sqEl = document.querySelector(`[data-square="${m.to}"]`);
        if (sqEl) {
            const indicator = document.createElement('div');
            indicator.classList.add('legal-indicator');
            if (chessGame.get(m.to)) {
                indicator.classList.add('capture');
            }
            sqEl.appendChild(indicator);
        }
    });
}

// Highlight Squares
function highlightSquare(squareName, className) {
    const sqEl = document.querySelector(`[data-square="${squareName}"]`);
    if (sqEl) {
        sqEl.classList.add(className);
    }
}

// Clear Chessboard Highlights
function clearHighlights() {
    document.querySelectorAll('.square').forEach(sq => {
        sq.classList.remove('selected', 'last-move', 'hint');
        const indicator = sq.querySelector('.legal-indicator');
        if (indicator) {
            sq.removeChild(indicator);
        }
    });
}

// Execute Move
function executeMove(fromSquare, toSquare) {
    if (!currentPuzzle) return;

    // Check if move requires promotion (defaulting to Queen)
    const piece = chessGame.get(fromSquare);
    const isPromotion = piece && piece.type === 'p' && 
                        (toSquare.endsWith('8') || toSquare.endsWith('1'));

    const moveOptions = {
        from: fromSquare,
        to: toSquare
    };
    if (isPromotion) {
        moveOptions.promotion = 'q';
    }

    // Try executing move in chessGame
    const moveResult = chessGame.move(moveOptions);

    if (!moveResult) {
        // Invalid move
        flashSquare(fromSquare, 'error-flash');
        flashSquare(toSquare, 'error-flash');
        return;
    }

    // Move is valid. Compare played move with target bestMove (Lichess best move is in UCI)
    const playedMoveUci = fromSquare + toSquare + (isPromotion ? 'q' : '');
    const targetMoveUci = currentPuzzle.bestMove;

    if (playedMoveUci === targetMoveUci) {
        // Correct Move!
        clearHighlights();
        highlightSquare(fromSquare, 'last-move');
        highlightSquare(toSquare, 'last-move');
        flashSquare(toSquare, 'success-flash');
        
        showFeedback("Excellent move! You found the best solution.", "success");
        
        // Hide training buttons, show rating review buttons
        trainingControls.classList.add('hidden');
        reviewControls.classList.remove('hidden');

        // Re-render board with updated state (pieces placed)
        renderBoard();
    } else {
        // Incorrect Move! Revert state
        chessGame.undo();
        wrongAttempts++;
        flashSquare(toSquare, 'error-flash');
        
        showFeedback("Not the best move. Try again!", "error");
    }
}

function flashSquare(squareName, className) {
    const sqEl = document.querySelector(`[data-square="${squareName}"]`);
    if (sqEl) {
        sqEl.classList.add(className);
        setTimeout(() => {
            sqEl.classList.remove(className);
        }, 600);
    }
}

// Hint Handler
function handleHint() {
    if (!currentPuzzle) return;

    // Highlight starting square of the correct move (e.g. from "e2e4" -> highlight "e2")
    const fromSquare = currentPuzzle.bestMove.substring(0, 2);
    
    clearHighlights();
    highlightSquare(fromSquare, 'hint');
    
    // Describe piece to move
    const piece = chessGame.get(fromSquare);
    let pieceName = "Piece";
    if (piece) {
        const names = { 'p': 'Pawn', 'n': 'Knight', 'b': 'Bishop', 'r': 'Rook', 'q': 'Queen', 'k': 'King' };
        pieceName = names[piece.type];
    }

    showFeedback(`Hint: Move your ${pieceName} from ${fromSquare}.`, "info");
}

// Show Solution
function handleSolution() {
    if (!currentPuzzle) return;

    // Show solution move clearly
    const fromSquare = currentPuzzle.bestMove.substring(0, 2);
    const toSquare = currentPuzzle.bestMove.substring(2, 4);

    clearHighlights();
    highlightSquare(fromSquare, 'hint');
    highlightSquare(toSquare, 'hint');

    // Make move on board
    chessGame.load(currentPuzzle.fen);
    chessGame.move({
        from: fromSquare,
        to: toSquare,
        promotion: currentPuzzle.bestMove.length > 4 ? currentPuzzle.bestMove.charAt(4) : undefined
    });
    renderBoard();

    showFeedback(`The best move was: ${currentPuzzle.bestMove}`, "info");

    // Skip to review rating but mark as fail (Rating 1 - Hard)
    trainingControls.classList.add('hidden');
    reviewControls.classList.remove('hidden');
    
    // Set wrong attempts high to penalize spaced repetition E-factor
    wrongAttempts = 5; 
}

// Skip puzzle
function handleSkip() {
    loadNextDuePuzzle();
}

// UI Rendering Utilities
function showFeedback(msg, type) {
    feedbackMsg.textContent = msg;
    feedbackMsg.className = `feedback-msg ${type}`;
    feedbackMsg.classList.remove('hidden');
}

function updateUI() {
    // 1. Update active user badge
    if (username) {
        if (activeUsernameEl) activeUsernameEl.textContent = username;
        if (activeUserBadge) activeUserBadge.classList.remove('hidden');
    } else {
        if (activeUserBadge) activeUserBadge.classList.add('hidden');
    }

    // 2. Update stats
    const totalPuzzles = puzzles.length;
    const duePuzzles = getDuePuzzles().length;
    
    // Mastered: reps >= 4
    const masteredPuzzles = puzzles.filter(p => p.reps >= 4).length;

    statDue.textContent = duePuzzles;
    statTotal.textContent = totalPuzzles;
    statMastered.textContent = masteredPuzzles;

    // 3. Render sidebar lists
    renderLists();
}

function renderLists() {
    // Clear list boxes
    duePuzzleList.innerHTML = '';
    allPuzzleList.innerHTML = '';

    // Due list
    const due = getDuePuzzles();
    if (due.length === 0) {
        duePuzzleList.innerHTML = `
            <div class="list-empty">
                <i data-lucide="check-circle-2"></i>
                <p>No blunders due for review today!</p>
            </div>
        `;
    } else {
        due.forEach(p => {
            const card = createPuzzleCard(p, true);
            duePuzzleList.appendChild(card);
        });
    }

    // All list
    if (puzzles.length === 0) {
        allPuzzleList.innerHTML = `
            <div class="list-empty">
                <i data-lucide="info"></i>
                <p>Fetch games to build your blunder database.</p>
            </div>
        `;
    } else {
        // Sort all puzzles: newest first
        const sortedAll = [...puzzles].reverse();
        sortedAll.forEach(p => {
            const card = createPuzzleCard(p, false);
            allPuzzleList.appendChild(card);
        });
    }

    // Re-initialize icons inside dynamic HTML
    lucide.createIcons();
}

function createPuzzleCard(puzzle, isDueList) {
    const card = document.createElement('div');
    card.classList.add('puzzle-card');
    if (currentPuzzle && currentPuzzle.id === puzzle.id) {
        card.classList.add('active-review');
    }

    const nextDueStr = isDueList 
        ? `<span class="puzzle-badge due">Due Today</span>` 
        : `<span class="puzzle-badge">Reps: ${puzzle.reps}</span>`;

    card.innerHTML = `
        <div class="puzzle-card-info">
            <span class="puzzle-title">${puzzle.color === 'white' ? 'You (White)' : 'You (Black)'} vs ${puzzle.opponent}</span>
            <span class="puzzle-meta">
                ${nextDueStr}
                <span>${puzzle.date}</span>
            </span>
        </div>
        <div class="puzzle-card-actions">
            <i data-lucide="chevron-right"></i>
        </div>
    `;

    card.addEventListener('click', () => {
        loadPuzzle(puzzle);
    });

    return card;
}

// Start the application
window.onload = init;

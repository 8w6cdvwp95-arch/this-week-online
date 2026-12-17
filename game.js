/* ================================================================
   game.js — the LOGIC of the game (what happens, and when).
   ================================================================
   How to read this file:
   - Lines starting with // are comments: notes for humans. The
     browser ignores them.
   - "const" makes a value that never changes. "let" makes a value
     that can change while the game runs.
   - A "function" is a named list of steps. It only runs when
     something "calls" it, e.g. startGame().

   The order of events:
   1. The page opens -> loadQuestions() reads questions.json.
   2. The player taps Play -> startGame().
   3. Each question: showQuestion() -> timer runs -> chooseAnswer().
   4. After the last question: finishGame() -> showResults().
   5. "Share my result" -> showShare() -> Copy button.
   ================================================================ */


/* ================================================================
   ✏️ SETTINGS YOU'RE LIKELY TO CHANGE
   ================================================================ */

// The game's name. Used on the start screen, the browser tab and the share text.
const GAME_TITLE = "This Week Online";

// How many seconds the player gets for each question.
const SECONDS_PER_QUESTION = 20;

// How long (in milliseconds; 1000 = 1 second) the green/red feedback
// stays on screen before the next question appears.
const FEEDBACK_DELAY_MS = 1200;

// Rank titles. The game goes down this list from the TOP and uses the
// first one whose minScore the player reached.
// So keep it ordered from the HIGHEST minScore to the LOWEST, and keep
// a minScore: 0 entry at the bottom so everyone gets a title.
 const RANKS = [
   { minScore: 7, title: "So you know DADA?" },
   { minScore: 5, title: "They don't know that they have met their match?" },
   { minScore: 3, title: "Internet visa holder" },
   { minScore: 0, title: "So how does that grass feel?" },
 ];
 
// Optional link added to the end of the share text, e.g. your
// GitHub Pages address once it's online. Leave as "" for no link.
const SHARE_LINK = "";

// While testing, this shows a "Reset this week" button on the start
// screen so you can play again. Set it to false before you go live.
const TESTING_MODE = true;


/* ================================================================
   GAME STATE — the game's "memory" while it's running.
   These change as you play. You shouldn't need to edit them.
   ================================================================ */

let quiz = null;            // Everything from questions.json once loaded
let currentIndex = 0;       // Which question we're on (0 = the first one)
let score = 0;              // How many right so far
let results = [];           // One entry per question: was it right, what was picked
let totalTimeMs = 0;        // Total thinking time, in milliseconds
let timeLeft = 0;           // Seconds left on the current question
let timerId = null;         // A handle so we can stop the ticking timer
let questionStartTime = 0;  // The moment the current question appeared
let answered = false;       // Stops a question being answered twice


/* ================================================================
   SMALL HELPERS
   ================================================================ */

// Shortcut: find an element in index.html by its id="...".
function $(id) {
  return document.getElementById(id);
}

// Show one screen and hide all the others.
// Example: showScreen("screen-results")
function showScreen(screenId) {
  const screens = document.querySelectorAll(".screen");
  screens.forEach(function (screen) {
    screen.classList.add("hidden");
  });
  $(screenId).classList.remove("hidden");
  window.scrollTo(0, 0); // start each screen at the top
}

// Turn milliseconds into friendly text like "48s" or "1m 05s".
function formatTime(ms) {
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) {
    return seconds + "s";
  }
  // padStart adds a leading zero: 5 -> "05"
  return minutes + "m " + String(seconds).padStart(2, "0") + "s";
}

// Show a message on the start screen. isError makes it red.
function showStartMessage(text, isError) {
  const el = $("start-message");
  el.textContent = text;
  el.classList.toggle("error", Boolean(isError));
}


/* ================================================================
   SAVING "ALREADY PLAYED" (localStorage)
   ================================================================
   localStorage is a small notebook the browser keeps for this page,
   on this device. We write down each week's result in it, so the
   game knows you've already played.

   Some browsers block localStorage (e.g. strict private mode). Every
   use is wrapped in try/catch: "try this, and if it fails, catch the
   problem quietly instead of crashing". If saving fails, the game
   still works; it just can't remember that you played.
   ================================================================ */

// The name we save this week's result under, e.g. "twol-week-1".
function storageKey() {
  return "twol-week-" + quiz.week;
}

function saveResult(data) {
  try {
    // localStorage only stores text, so JSON.stringify turns our data into text.
    localStorage.setItem(storageKey(), JSON.stringify(data));
  } catch (error) {
    // Couldn't save. Not a big deal; carry on.
  }
}

function loadResult() {
  try {
    const text = localStorage.getItem(storageKey());
    return text ? JSON.parse(text) : null; // null means "nothing saved"
  } catch (error) {
    return null;
  }
}

function clearResult() {
  try {
    localStorage.removeItem(storageKey());
  } catch (error) {
    // Nothing to do.
  }
}


/* ================================================================
   LOADING THE QUESTIONS
   ================================================================
   When the page is online (e.g. on GitHub Pages), fetch() reads
   questions.json automatically.

   When you open index.html by double-clicking, browsers block fetch()
   from reading other files on your computer (a safety rule). In that
   case we show a file picker so you can choose questions.json by hand.
   Either way, the text ends up in useQuestionsText() below.
   ================================================================ */

function loadQuestions() {
  fetch("questions.json")
    .then(function (response) {
      if (!response.ok) {
        throw new Error("Could not find questions.json");
      }
      return response.text();
    })
    .then(function (text) {
      useQuestionsText(text);
    })
    .catch(function () {
      // Loading was blocked or the file wasn't found: ask for the file instead.
      $("start-week").textContent = "Almost ready";
      $("file-picker").classList.remove("hidden");
    });
}

// Runs when you pick a file in the file picker.
$("file-input").addEventListener("change", function (event) {
  const file = event.target.files[0];
  if (!file) return;
  file.text().then(useQuestionsText);
});

// Takes the raw text of questions.json, checks it, and gets the game ready.
function useQuestionsText(text) {
  let data;
  try {
    data = JSON.parse(text); // turn the text into data the game can use
  } catch (error) {
    // The file has a typo (a missing comma, quote or bracket).
    showStartMessage(
      "questions.json has a typo, so it can't be read.\n" +
      "Browser says: " + error.message + "\n" +
      "Tip: paste the file into jsonlint.com to find the exact line.",
      true
    );
    return;
  }

  const problem = checkQuiz(data);
  if (problem) {
    showStartMessage("Problem in questions.json:\n" + problem, true);
    return;
  }

  quiz = data;
  $("file-picker").classList.add("hidden");
  setupStartScreen();
}

// Checks questions.json has everything the game needs.
// Returns a plain-English problem description, or "" if all is fine.
function checkQuiz(data) {
  if (data.week === undefined) {
    return 'It needs a "week" at the top, e.g. "week": 1';
  }
  if (!Array.isArray(data.questions) || data.questions.length === 0) {
    return 'It needs a "questions" list with at least one question.';
  }
  for (let i = 0; i < data.questions.length; i++) {
    const q = data.questions[i];
    const n = i + 1; // humans count from 1, computers from 0
    if (typeof q.question !== "string") {
      return "Question " + n + ' is missing its "question" text.';
    }
    if (!Array.isArray(q.answers) || q.answers.length !== 4) {
      return "Question " + n + ' needs exactly 4 "answers".';
    }
    if (![0, 1, 2, 3].includes(q.correct)) {
      return "Question " + n + ': "correct" must be 0, 1, 2 or 3 (with no quotes). ' +
             "0 means the first answer.";
    }
    if (typeof q.explain !== "string") {
      return "Question " + n + ' is missing its "explain" text.';
    }
  }
  return "";
}


/* ================================================================
   SCREEN 1: START
   ================================================================ */

function setupStartScreen() {
  $("start-week").textContent = "Week " + quiz.week;
  $("btn-play").disabled = false;

  const saved = loadResult();
  if (saved) {
    // Already played this week: the button shows their result instead.
    showStartMessage("You've already played this week. Come back next week!");
    $("btn-play").textContent = "See my result";
  } else {
    showStartMessage("");
    $("btn-play").textContent = "Play";
  }
}

$("btn-play").addEventListener("click", function () {
  const saved = loadResult();
  if (saved) {
    // Put the saved result back into the game's memory and show it.
    results = saved.results;
    score = saved.score;
    totalTimeMs = saved.totalTimeMs;
    showResults();
  } else {
    startGame();
  }
});

// Testing helper: forget this week's result so you can play again.
$("btn-reset").addEventListener("click", function () {
  clearResult();
  setupStartScreen();
  showStartMessage("Reset done. You can play again.");
});


/* ================================================================
   SCREEN 2: QUESTIONS
   ================================================================ */

function startGame() {
  // Clear everything from any earlier game.
  currentIndex = 0;
  score = 0;
  results = [];
  totalTimeMs = 0;
  showScreen("screen-question");
  showQuestion();
}

function showQuestion() {
  const q = quiz.questions[currentIndex];
  answered = false;

  $("q-progress").textContent =
    "Question " + (currentIndex + 1) + " of " + quiz.questions.length;
  $("q-text").textContent = q.question;

  // Remove the old answer buttons, then make 4 new ones.
  const box = $("answers");
  box.innerHTML = "";
  q.answers.forEach(function (answerText, index) {
    const button = document.createElement("button");
    button.className = "answer";
    button.textContent = answerText;
    button.addEventListener("click", function () {
      chooseAnswer(index);
    });
    box.appendChild(button);
  });

  startTimer();
}

function startTimer() {
  timeLeft = SECONDS_PER_QUESTION;
  questionStartTime = Date.now(); // remember when the question appeared

  // Snap the timer bar back to full instantly (no sliding animation).
  // The "offsetWidth" line is a known trick that makes the browser apply
  // the change right away before we switch the animation back on.
  const fill = $("timer-fill");
  fill.style.transition = "none";
  fill.style.width = "100%";
  void fill.offsetWidth;
  fill.style.transition = "";

  updateTimerDisplay();

  // setInterval runs the code inside every 1000 ms (every second).
  timerId = setInterval(function () {
    timeLeft = timeLeft - 1;
    updateTimerDisplay();
    if (timeLeft <= 0) {
      chooseAnswer(-1); // -1 means "ran out of time, nothing chosen"
    }
  }, 1000);
}

function stopTimer() {
  clearInterval(timerId);
}

function updateTimerDisplay() {
  $("q-timer").textContent = timeLeft;
  $("q-timer").classList.toggle("low", timeLeft <= 5); // red at 5s or less
  $("timer-fill").style.width = (timeLeft / SECONDS_PER_QUESTION) * 100 + "%";
}

// Runs when an answer is tapped, or when time runs out (chosenIndex = -1).
function chooseAnswer(chosenIndex) {
  if (answered) return; // ignore extra taps
  answered = true;
  stopTimer();

  // Add how long this question took (never more than the time limit).
  const timeTaken = Date.now() - questionStartTime;
  totalTimeMs += Math.min(timeTaken, SECONDS_PER_QUESTION * 1000);

  const q = quiz.questions[currentIndex];
  const isCorrect = chosenIndex === q.correct;
  if (isCorrect) {
    score = score + 1;
  }
  results.push({ correct: isCorrect, chosen: chosenIndex });

  if (chosenIndex === -1) {
    $("q-timer").textContent = "Time's up!";
  }

  // Instant feedback: right answer turns green, a wrong pick turns red.
  const buttons = $("answers").children;
  for (let i = 0; i < buttons.length; i++) {
    buttons[i].disabled = true;
    if (i === q.correct) {
      buttons[i].classList.add("correct");
    } else if (i === chosenIndex) {
      buttons[i].classList.add("wrong");
    }
  }

  // Wait a moment so the player sees the colours, then move on.
  setTimeout(nextQuestion, FEEDBACK_DELAY_MS);
}

function nextQuestion() {
  currentIndex = currentIndex + 1;
  if (currentIndex < quiz.questions.length) {
    showQuestion();
  } else {
    finishGame();
  }
}

function finishGame() {
  // Remember this week's result on this device.
  saveResult({ results: results, score: score, totalTimeMs: totalTimeMs });
  showResults();
}


/* ================================================================
   SCREEN 3: RESULTS
   ================================================================ */

// Find the rank title for a score (see RANKS at the top).
function getRank(points) {
  for (let i = 0; i < RANKS.length; i++) {
    if (points >= RANKS[i].minScore) {
      return RANKS[i].title;
    }
  }
  return ""; // only happens if there's no minScore: 0 entry
}

function showResults() {
  const total = quiz.questions.length;
  $("r-score").textContent = score + "/" + total;
  $("r-rank").textContent = getRank(score);

  // Build an explanation box for each wrong answer.
  const list = $("r-wrong");
  list.innerHTML = "";
  results.forEach(function (result, index) {
    if (result.correct) return; // skip the ones they got right
    const q = quiz.questions[index];

    const item = document.createElement("div");
    item.className = "wrong-item";

    const questionLine = document.createElement("p");
    questionLine.innerHTML = "<strong></strong>";
    questionLine.firstChild.textContent = q.question;

    const answerLine = document.createElement("p");
    answerLine.className = "wrong-answer";
    answerLine.textContent = "Answer: " + q.answers[q.correct];

    const explainLine = document.createElement("p");
    explainLine.textContent = q.explain;

    item.append(questionLine, answerLine, explainLine);
    list.appendChild(item);
  });

  if (score === total) {
    list.innerHTML = "<p>Perfect score. Nothing to explain!</p>";
  }

  showScreen("screen-results");
}

$("btn-to-share").addEventListener("click", showShare);


/* ================================================================
   SCREEN 4: SHARE
   ================================================================ */

// ✏️ LIKELY TO CHANGE: the share text.
// It only uses squares, score and time, so it gives no answers away.
// "\n" means "new line".
function buildShareText() {
  const squares = results
    .map(function (r) { return r.correct ? "🟩" : "🟥"; })
    .join("");

  let text =
    GAME_TITLE + " · Week " + quiz.week + "\n" +
    squares + "\n" +
    score + "/" + quiz.questions.length + " in " + formatTime(totalTimeMs) +
    " · " + getRank(score);

  if (SHARE_LINK) {
    text = text + "\n" + SHARE_LINK;
  }
  return text;
}

function showShare() {
  $("share-text").textContent = buildShareText();
  $("copy-status").textContent = "";
  showScreen("screen-share");
}

$("btn-copy").addEventListener("click", function () {
  const text = buildShareText();
  // The modern way to copy. Some browsers don't allow it, so we have a backup.
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text)
      .then(copied)
      .catch(function () { oldStyleCopy(text); });
  } else {
    oldStyleCopy(text);
  }
});

// Backup copy method: put the text in a hidden box, select it, copy it.
function oldStyleCopy(text) {
  const box = document.createElement("textarea");
  box.value = text;
  box.style.position = "fixed";
  box.style.opacity = "0";
  document.body.appendChild(box);
  box.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (error) {
    ok = false;
  }
  document.body.removeChild(box);
  if (ok) {
    copied();
  } else {
    $("copy-status").textContent = "Couldn't copy. Select the text above and copy it by hand.";
  }
}

function copied() {
  $("copy-status").textContent = "Copied! Paste it anywhere.";
}

$("btn-back").addEventListener("click", function () {
  showScreen("screen-results");
});


/* ================================================================
   START-UP — this runs once, when the page opens.
   ================================================================ */

document.title = GAME_TITLE;
$("game-title").textContent = GAME_TITLE;
if (TESTING_MODE) {
  $("btn-reset").classList.remove("hidden");
}
loadQuestions();

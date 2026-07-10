/* ==========================================================================
   Language Translator — script.js
   Handles: translation API calls, UI interactions, TTS, history, dark mode
   ========================================================================== */

/* --------------------------------------------------------------------------
   1. CONFIGURATION
   Keep API settings here so they're easy to find and swap out.

   This project uses the MyMemory Translation API (https://mymemory.translated.net)
   because it's completely free and requires NO API key or signup — it works
   directly from a static site via a simple GET request.

   Free tier limits (per MyMemory's published terms):
     - Max 500 bytes of text per single request (this app auto-chunks
       longer text into multiple requests behind the scenes).
     - 5,000 characters/day per IP address anonymously.
     - 50,000 characters/day if you provide a contact email below —
       useful if you outgrow the anonymous limit.
   -------------------------------------------------------------------------- */
   const CONFIG = {
  // MyMemory Translation API
  API_URL: "https://api.mymemory.translated.net/get",

  // Optional: Add your email to increase the free quota.
  // Leave blank if you don't want to use it.
  CONTACT_EMAIL: "",

  // Maximum bytes per request
  MAX_BYTES_PER_REQUEST: 480,

  // Maximum history items
  MAX_HISTORY_ITEMS: 10,
};
async function translateSingleChunk(text, sourceLang, targetLang) {

    const response = await fetch("https://translate.argosopentech.com/translate", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            q: text,
            source: sourceLang,
            target: targetLang,
            format: "text"
        })
    });

    if (!response.ok) {
        throw new Error("Translation failed.");
    }

    const data = await response.json();

    return data.translatedText;
}

/* --------------------------------------------------------------------------
   FLAP BOARD WORDS
   "Hello" in a rotating set of scripts, used by the split-flap header ticker.
   Each word is padded/truncated to TILE_COUNT characters at render time.
   -------------------------------------------------------------------------- */
const FLAP_TILE_COUNT = 10;
const FLAP_WORDS = [
  "HELLO",
  "नमस्ते",
  "BONJOUR",
  "HALLO",
  "HOLA",
  "வணக்கம்",
  "こんにちは",
  "안녕하세요",
  "你好",
  "مرحبا",
  "ПРИВЕТ",
];

/* --------------------------------------------------------------------------
   2. SUPPORTED LANGUAGES
   Code/name pairs used to populate both dropdowns. MyMemory identifies
   Chinese as "zh-CN" specifically, so that's used here instead of plain "zh".
   Note: MyMemory's API requires an explicit source language for every
   request — it has no "auto-detect" mode, so that option isn't offered.
   -------------------------------------------------------------------------- */
const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "hi", name: "Hindi" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "es", name: "Spanish" },
  { code: "ta", name: "Tamil" },
  { code: "te", name: "Telugu" },
  { code: "ml", name: "Malayalam" },
  { code: "kn", name: "Kannada" },
  { code: "bn", name: "Bengali" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "zh-CN", name: "Chinese" },
  { code: "ar", name: "Arabic" },
  { code: "ru", name: "Russian" },
];

/* --------------------------------------------------------------------------
   3. DOM REFERENCES
   -------------------------------------------------------------------------- */
const inputText = document.getElementById("inputText");
const outputText = document.getElementById("outputText");
const sourceLanguageSelect = document.getElementById("sourceLanguage");
const targetLanguageSelect = document.getElementById("targetLanguage");
const swapLanguagesBtn = document.getElementById("swapLanguages");
const translateBtn = document.getElementById("translateBtn");
const clearBtn = document.getElementById("clearBtn");
const copyBtn = document.getElementById("copyBtn");
const speakBtn = document.getElementById("speakBtn");
const downloadBtn = document.getElementById("downloadBtn");
const charCountEl = document.getElementById("charCount");
const wordCountEl = document.getElementById("wordCount");
const outputCharCountEl = document.getElementById("outputCharCount");
const loadingSpinner = document.getElementById("loadingSpinner");
const errorBox = document.getElementById("errorBox");
const errorMessage = document.getElementById("errorMessage");
const darkModeToggle = document.getElementById("darkModeToggle");
const historyList = document.getElementById("historyList");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const flapBoard = document.getElementById("flapBoard");

// Holds the most recent translated text (used by Copy / Speak / Download)
let currentTranslation = "";

/* --------------------------------------------------------------------------
   4. INITIALIZATION
   -------------------------------------------------------------------------- */
function init() {
  populateLanguageDropdowns();
  setDefaultLanguages();
  loadDarkModePreference();
  renderHistory();
  attachEventListeners();
  initFlapBoard();

  // Auto-focus the input textarea when the page loads
  inputText.focus();
}

// Build <option> elements for both dropdowns from the LANGUAGES list
function populateLanguageDropdowns() {
  LANGUAGES.forEach((lang) => {
    const sourceOption = document.createElement("option");
    sourceOption.value = lang.code;
    sourceOption.textContent = lang.name;
    sourceLanguageSelect.appendChild(sourceOption);

    const targetOption = document.createElement("option");
    targetOption.value = lang.code;
    targetOption.textContent = lang.name;
    targetLanguageSelect.appendChild(targetOption);
  });
}

function setDefaultLanguages() {
  sourceLanguageSelect.value = "en";
  targetLanguageSelect.value = "hi"; // Default target: Hindi
}

/* --------------------------------------------------------------------------
   5. EVENT LISTENERS
   -------------------------------------------------------------------------- */
function attachEventListeners() {
  inputText.addEventListener("input", handleInputChange);
  translateBtn.addEventListener("click", handleTranslate);
  swapLanguagesBtn.addEventListener("click", handleSwapLanguages);
  clearBtn.addEventListener("click", handleClear);
  copyBtn.addEventListener("click", handleCopy);
  speakBtn.addEventListener("click", handleSpeak);
  downloadBtn.addEventListener("click", handleDownload);
  darkModeToggle.addEventListener("click", toggleDarkMode);
  clearHistoryBtn.addEventListener("click", clearHistory);

  // Keyboard shortcut: Ctrl + Enter (or Cmd + Enter on Mac) triggers translate
  document.addEventListener("keydown", (event) => {
    const isEnterCombo = (event.ctrlKey || event.metaKey) && event.key === "Enter";
    if (isEnterCombo) {
      event.preventDefault();
      handleTranslate();
    }
  });
}

/* --------------------------------------------------------------------------
   6. INPUT HANDLING — character & word counters
   -------------------------------------------------------------------------- */
function handleInputChange() {
  const text = inputText.value;
  const charLength = text.length;
  const wordLength = text.trim() === "" ? 0 : text.trim().split(/\s+/).length;

  charCountEl.textContent = `${charLength} / 5000 characters`;
  wordCountEl.textContent = `${wordLength} word${wordLength === 1 ? "" : "s"}`;
}

/* --------------------------------------------------------------------------
   7. TRANSLATION LOGIC
   -------------------------------------------------------------------------- */
async function handleTranslate() {
  const textToTranslate = inputText.value.trim();

  // Prevent translation if input is empty
  if (textToTranslate === "") {
    showError("Please enter some text to translate.");
    return;
  }

  const sourceLang = sourceLanguageSelect.value;
  const targetLang = targetLanguageSelect.value;

  setLoadingState(true);
  hideError();

  try {
    const translatedText = await translateText(textToTranslate, sourceLang, targetLang);

    currentTranslation = translatedText;
    displayTranslation(translatedText);
    addToHistory(textToTranslate, translatedText, sourceLang, targetLang);
  } catch (error) {
    console.error("Translation failed:", error);
    showError(error.message || "Something went wrong while translating. Please try again.");
  } finally {
    setLoadingState(false);
  }
}

// Calls the MyMemory REST API using fetch() + async/await.
// Long text is automatically split into request-sized chunks (MyMemory
// caps a single request at 500 bytes), translated in order, then rejoined.
async function translateText(text, sourceLang, targetLang) {
  const chunks = splitIntoByteSafeChunks(text, CONFIG.MAX_BYTES_PER_REQUEST);
  const translatedChunks = [];

  for (const chunk of chunks) {
    const translatedChunk = await translateSingleChunk(chunk, sourceLang, targetLang);
    translatedChunks.push(translatedChunk);
  }

  return translatedChunks.join(" ");
}

// Sends one chunk of text (already within MyMemory's byte limit) to the API.
async function translateSingleChunk(text, sourceLang, targetLang) {
  const params = new URLSearchParams({
    q: text,
    langpair: `${sourceLang}|${targetLang}`,
  });

  // Include a contact email if one has been configured, to raise the
  // daily quota from 5,000 to 50,000 characters.
  if (CONFIG.CONTACT_EMAIL) {
    params.set("de", CONFIG.CONTACT_EMAIL);
  }

  const response = await fetch(`${CONFIG.API_URL}?${params.toString()}`);

  if (!response.ok) {
    throw new Error("Translation request failed. Please try again.");
  }

  const data = await response.json();

  // MyMemory returns HTTP 200 even for some failure states, so check its
  // own responseStatus field rather than relying on response.ok alone.
  if (data.responseStatus && Number(data.responseStatus) !== 200) {
    throw new Error(data.responseDetails || "Translation failed. Please try again.");
  }

  const translatedText = data?.responseData?.translatedText;

  if (!translatedText) {
    throw new Error("The API did not return a translation. Please try again.");
  }

  // MyMemory embeds a warning inside translatedText (rather than an error
  // status) once the free daily quota is used up — catch that case here.
  if (translatedText.toUpperCase().includes("MYMEMORY WARNING")) {
    throw new Error(
      "Daily free translation quota reached for your network. Please try again tomorrow, or add a contact email in CONFIG to raise the limit."
    );
  }

  return translatedText;
}

// Splits text into chunks that each stay under maxBytes when UTF-8 encoded,
// breaking on sentence or word boundaries where possible so translations
// read naturally once rejoined.
function splitIntoByteSafeChunks(text, maxBytes) {
  const encoder = new TextEncoder();

  if (encoder.encode(text).length <= maxBytes) {
    return [text];
  }

  // Prefer splitting on sentence boundaries; fall back to words if a single
  // "sentence" is still too long on its own.
  const sentences = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
  const chunks = [];
  let currentChunk = "";

  sentences.forEach((sentence) => {
    const candidate = currentChunk + sentence;

    if (encoder.encode(candidate).length <= maxBytes) {
      currentChunk = candidate;
      return;
    }

    if (currentChunk) {
      chunks.push(currentChunk.trim());
      currentChunk = "";
    }

    // A single sentence that's still too long gets split word-by-word.
    if (encoder.encode(sentence).length > maxBytes) {
      const words = sentence.split(/\s+/);
      let wordChunk = "";
      words.forEach((word) => {
        const wordCandidate = wordChunk ? `${wordChunk} ${word}` : word;
        if (encoder.encode(wordCandidate).length <= maxBytes) {
          wordChunk = wordCandidate;
        } else {
          if (wordChunk) chunks.push(wordChunk.trim());
          wordChunk = word;
        }
      });
      if (wordChunk) currentChunk = wordChunk;
    } else {
      currentChunk = sentence;
    }
  });

  if (currentChunk) {
    chunks.push(currentChunk.trim());
  }

  return chunks.filter((chunk) => chunk.length > 0);
}

/* --------------------------------------------------------------------------
   8. UI STATE HELPERS
   -------------------------------------------------------------------------- */
function setLoadingState(isLoading) {
  translateBtn.disabled = isLoading;

  if (isLoading) {
    loadingSpinner.classList.remove("hidden");
    outputText.classList.add("hidden");
  } else {
    loadingSpinner.classList.add("hidden");
    outputText.classList.remove("hidden");
  }
}

function displayTranslation(text) {
  outputText.textContent = text;
  outputCharCountEl.textContent = `${text.length} characters`;
}

function showError(message) {
  errorMessage.textContent = message;
  errorBox.classList.remove("hidden");
  outputText.classList.add("hidden");
}

function hideError() {
  errorBox.classList.add("hidden");
  outputText.classList.remove("hidden");
}

/* --------------------------------------------------------------------------
   9. SWAP LANGUAGES
   -------------------------------------------------------------------------- */
function handleSwapLanguages() {
  const currentSource = sourceLanguageSelect.value;
  const currentTarget = targetLanguageSelect.value;

  sourceLanguageSelect.value = currentTarget;
  targetLanguageSelect.value = currentSource;

  // Also swap the text content, if a translation already exists
  if (currentTranslation) {
    const tempText = inputText.value;
    inputText.value = currentTranslation;
    handleInputChange();
    displayTranslation(tempText);
    currentTranslation = tempText;
  }
}

/* --------------------------------------------------------------------------
   10. CLEAR
   -------------------------------------------------------------------------- */
function handleClear() {
  inputText.value = "";
  currentTranslation = "";
  outputText.innerHTML = '<span class="placeholder-text">Translation will appear here...</span>';
  handleInputChange();
  outputCharCountEl.textContent = "0 characters";
  hideError();
  inputText.focus();
}

/* --------------------------------------------------------------------------
   11. COPY TO CLIPBOARD
   -------------------------------------------------------------------------- */
async function handleCopy() {
  if (!currentTranslation) {
    showError("There is no translation to copy yet.");
    return;
  }

  try {
    await navigator.clipboard.writeText(currentTranslation);
    flashButtonFeedback(copyBtn, "Copied!", "fa-check");
  } catch (error) {
    console.error("Copy failed:", error);
    showError("Could not copy text. Please copy it manually.");
  }
}

// Briefly changes a button's label/icon to confirm an action succeeded
function flashButtonFeedback(button, tempLabel, tempIconClass) {
  const originalHTML = button.innerHTML;
  button.innerHTML = `<i class="fa-solid ${tempIconClass}"></i> ${tempLabel}`;
  setTimeout(() => {
    button.innerHTML = originalHTML;
  }, 1500);
}

/* --------------------------------------------------------------------------
   12. TEXT-TO-SPEECH (Web Speech API)
   -------------------------------------------------------------------------- */
function handleSpeak() {
  if (!currentTranslation) {
    showError("There is no translation to read aloud yet.");
    return;
  }

  if (!("speechSynthesis" in window)) {
    showError("Text-to-Speech is not supported in this browser.");
    return;
  }

  // Cancel any speech that's currently in progress before starting new speech
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(currentTranslation);
  utterance.lang = mapLangCodeToSpeechLocale(targetLanguageSelect.value);

  window.speechSynthesis.speak(utterance);
}

// The Web Speech API expects BCP-47 locale tags (e.g. "hi-IN"),
// so map our simple two-letter codes to reasonable defaults.
function mapLangCodeToSpeechLocale(code) {
  const localeMap = {
    en: "en-US",
    hi: "hi-IN",
    fr: "fr-FR",
    de: "de-DE",
    es: "es-ES",
    ta: "ta-IN",
    te: "te-IN",
    ml: "ml-IN",
    kn: "kn-IN",
    bn: "bn-IN",
    ja: "ja-JP",
    ko: "ko-KR",
    zh: "zh-CN",
    ar: "ar-SA",
    ru: "ru-RU",
  };
  return localeMap[code] || "en-US";
}

/* --------------------------------------------------------------------------
   13. DOWNLOAD TRANSLATED TEXT AS .TXT
   -------------------------------------------------------------------------- */
function handleDownload() {
  if (!currentTranslation) {
    showError("There is no translation to download yet.");
    return;
  }

  const blob = new Blob([currentTranslation], { type: "text/plain;charset=utf-8" });
  const downloadUrl = URL.createObjectURL(blob);

  const tempLink = document.createElement("a");
  tempLink.href = downloadUrl;
  tempLink.download = "translation.txt";
  document.body.appendChild(tempLink);
  tempLink.click();
  document.body.removeChild(tempLink);

  URL.revokeObjectURL(downloadUrl);
}

/* --------------------------------------------------------------------------
   14. DARK MODE TOGGLE (persisted via localStorage)
   -------------------------------------------------------------------------- */
function toggleDarkMode() {
  document.body.classList.toggle("dark-mode");
  const isDark = document.body.classList.contains("dark-mode");

  darkModeToggle.innerHTML = isDark
    ? '<i class="fa-solid fa-sun"></i>'
    : '<i class="fa-solid fa-moon"></i>';

  localStorage.setItem("translatorDarkMode", isDark ? "true" : "false");
}

function loadDarkModePreference() {
  const savedPreference = localStorage.getItem("translatorDarkMode");
  if (savedPreference === "true") {
    document.body.classList.add("dark-mode");
    darkModeToggle.innerHTML = '<i class="fa-solid fa-sun"></i>';
  }
}

/* --------------------------------------------------------------------------
   15. TRANSLATION HISTORY (last 10 translations, persisted via localStorage)
   -------------------------------------------------------------------------- */
function getHistory() {
  const stored = localStorage.getItem("translationHistory");
  return stored ? JSON.parse(stored) : [];
}

function saveHistory(history) {
  localStorage.setItem("translationHistory", JSON.stringify(history));
}

function addToHistory(originalText, translatedText, sourceLang, targetLang) {
  const history = getHistory();

  const newEntry = {
    original: originalText,
    translated: translatedText,
    source: sourceLang,
    target: targetLang,
    timestamp: new Date().toISOString(),
  };

  // Add newest entry to the front, then trim to the max allowed size
  history.unshift(newEntry);
  const trimmedHistory = history.slice(0, CONFIG.MAX_HISTORY_ITEMS);

  saveHistory(trimmedHistory);
  renderHistory();
}

function renderHistory() {
  const history = getHistory();

  if (history.length === 0) {
    historyList.innerHTML = '<li class="history-empty">No translations yet. Your recent translations will show up here.</li>';
    return;
  }

  historyList.innerHTML = "";

  history.forEach((entry) => {
    const listItem = document.createElement("li");
    listItem.className = "history-item";

    const sourceLangName = getLanguageName(entry.source);
    const targetLangName = getLanguageName(entry.target);

    listItem.innerHTML = `
      <div class="history-item-body">
        <div class="history-item-meta">
          <span>${sourceLangName} <i class="fa-solid fa-arrow-right history-item-arrow"></i> ${targetLangName}</span>
          <span>${formatTimestamp(entry.timestamp)}</span>
        </div>
        <div class="history-item-text">${escapeHtml(entry.translated)}</div>
      </div>
    `;

    // Clicking a history item reloads it into the translator for reuse
    listItem.addEventListener("click", () => {
      inputText.value = entry.original;
      sourceLanguageSelect.value = entry.source;
      targetLanguageSelect.value = entry.target;
      currentTranslation = entry.translated;
      displayTranslation(entry.translated);
      handleInputChange();
      hideError();
    });

    historyList.appendChild(listItem);
  });
}

function clearHistory() {
  localStorage.removeItem("translationHistory");
  renderHistory();
}

// Helper: look up a friendly language name from its code
function getLanguageName(code) {
  const lang = LANGUAGES.find((item) => item.code === code);
  return lang ? lang.name : code;
}

// Helper: format an ISO timestamp into a short, readable time
function formatTimestamp(isoString) {
  const date = new Date(isoString);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Helper: escape HTML special characters to prevent markup injection
// when rendering user-supplied text into innerHTML
function escapeHtml(unsafeText) {
  const div = document.createElement("div");
  div.textContent = unsafeText;
  return div.innerHTML;
}

/* --------------------------------------------------------------------------
   16. SPLIT-FLAP TICKER (header signature element)
   Renders a row of "flap tiles" and cycles them through FLAP_WORDS, flipping
   each character with a CSS 3D rotation — the way an airport departure
   board swaps letters.
   -------------------------------------------------------------------------- */
let flapWordIndex = 0;
let flapCurrentChars = new Array(FLAP_TILE_COUNT).fill(" ");

function initFlapBoard() {
  if (!flapBoard) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // Respect reduced-motion preference: show a static word, no animation.
    flapBoard.textContent = "";
    const staticWord = padWord(FLAP_WORDS[0]);
    staticWord.split("").forEach((char) => {
      const tile = document.createElement("span");
      tile.className = "flap-face-static";
      tile.textContent = char;
      flapBoard.appendChild(tile);
    });
    return;
  }

  // Build the initial set of tiles, each with a front and back face
  flapBoard.innerHTML = "";
  for (let i = 0; i < FLAP_TILE_COUNT; i++) {
    const tile = document.createElement("div");
    tile.className = "flap-tile";
    tile.innerHTML = `
      <div class="flap-face flap-face--front">&nbsp;</div>
      <div class="flap-face flap-face--back">&nbsp;</div>
    `;
    flapBoard.appendChild(tile);
  }

  // Show the first word immediately, then start cycling
  flipToWord(FLAP_WORDS[0]);
  setInterval(() => {
    flapWordIndex = (flapWordIndex + 1) % FLAP_WORDS.length;
    flipToWord(FLAP_WORDS[flapWordIndex]);
  }, 3200);
}

// Pads or truncates a word to the fixed tile count so every word fills the board
function padWord(word) {
  const chars = word.split("");
  if (chars.length >= FLAP_TILE_COUNT) {
    return chars.slice(0, FLAP_TILE_COUNT).join("");
  }
  return word + " ".repeat(FLAP_TILE_COUNT - chars.length);
}

// Flips every tile from its current character to the corresponding
// character of the target word, one tile per position.
function flipToWord(word) {
  const targetChars = padWord(word).split("");
  const tiles = flapBoard.querySelectorAll(".flap-tile");

  tiles.forEach((tile, index) => {
    const targetChar = targetChars[index];
    if (targetChar === flapCurrentChars[index]) return; // no change needed

    const frontFace = tile.querySelector(".flap-face--front");
    const backFace = tile.querySelector(".flap-face--back");

    backFace.textContent = targetChar;
    tile.classList.add("is-flipping");

    // After the flip animation finishes, promote the back face's value to
    // the front face and reset rotation instantly so the tile is ready
    // for the next flip.
    setTimeout(() => {
      frontFace.textContent = targetChar;
      tile.classList.remove("is-flipping");
      flapCurrentChars[index] = targetChar;
    }, 500);
  });
}

/* --------------------------------------------------------------------------
   17. KICK OFF
   -------------------------------------------------------------------------- */
document.addEventListener("DOMContentLoaded", init);

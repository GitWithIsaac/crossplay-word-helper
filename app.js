(function (root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }

  root.CrossplayWordHelper = api;

  if (typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", api.initApp);
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  const LETTER_SCORES = Object.freeze({
    A: 1,
    B: 3,
    C: 3,
    D: 2,
    E: 1,
    F: 4,
    G: 2,
    H: 4,
    I: 1,
    J: 8,
    K: 5,
    L: 1,
    M: 3,
    N: 1,
    O: 1,
    P: 3,
    Q: 10,
    R: 1,
    S: 1,
    T: 1,
    U: 1,
    V: 4,
    W: 4,
    X: 8,
    Y: 4,
    Z: 10,
  });

  const DEFAULT_DICTIONARY_SOURCES = Object.freeze([
    { url: "nwl2023.txt", label: "nwl2023.txt", sample: false },
    { url: "dictionary.txt", label: "dictionary.txt", sample: false },
    { url: "words.txt", label: "sample words.txt", sample: true },
  ]);
  const RACK_ONLY_GROUP = "Rack only";
  const STORED_DICTIONARY_KEY = "crossplay-word-helper.dictionary.v1";

  function normalizeWord(value) {
    const word = String(value || "")
      .trim()
      .split(/\s+/, 1)[0]
      .toUpperCase();
    return /^[A-Z]+$/.test(word) ? word : "";
  }

  function normalizeDictionaryText(text) {
    const seen = new Set();
    const words = [];

    String(text || "")
      .split(/\r?\n/)
      .map(normalizeWord)
      .forEach((word) => {
        if (word && !seen.has(word)) {
          seen.add(word);
          words.push(word);
        }
      });

    return words;
  }

  function parseRack(input) {
    const counts = new Map();
    let blanks = 0;

    String(input || "")
      .toUpperCase()
      .split("")
      .forEach((char) => {
        if (/[A-Z]/.test(char)) {
          counts.set(char, (counts.get(char) || 0) + 1);
        } else if (char === "?" || char === "*") {
          blanks += 1;
        }
      });

    return { counts, blanks };
  }

  function parsePatterns(input) {
    const seen = new Set();
    const patterns = [];

    String(input || "")
      .split(/\r?\n/)
      .map((line) => line.toUpperCase().replace(/[^A-Z?_]/g, ""))
      .filter(Boolean)
      .forEach((pattern) => {
        if (!seen.has(pattern)) {
          seen.add(pattern);
          patterns.push(pattern);
        }
      });

    return patterns;
  }

  function normalizeAffix(value) {
    return String(value || "")
      .toUpperCase()
      .replace(/[^A-Z]/g, "");
  }

  function safePositiveInteger(value, fallback) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  function scoreWord(word, wildcardPositions) {
    const wildcards = wildcardPositions || new Set();

    return word.split("").reduce((total, letter, index) => {
      if (wildcards.has(index)) {
        return total;
      }

      return total + (LETTER_SCORES[letter] || 0);
    }, 0);
  }

  function cloneRack(rack) {
    return {
      counts: new Map(rack.counts),
      blanks: rack.blanks,
    };
  }

  // Consumes only the letters that must come from the rack. Fixed fragment
  // letters are omitted before this function runs because they are board tiles.
  function consumeRackForPositions(word, positions, rack) {
    const remaining = cloneRack(rack);
    const usedTiles = [];
    const wildcardPositions = new Set();

    for (const index of positions) {
      const letter = word[index];
      const available = remaining.counts.get(letter) || 0;

      if (available > 0) {
        remaining.counts.set(letter, available - 1);
        usedTiles.push({ letter, index, wildcard: false });
      } else if (remaining.blanks > 0) {
        remaining.blanks -= 1;
        wildcardPositions.add(index);
        usedTiles.push({ letter, index, wildcard: true });
      } else {
        return null;
      }
    }

    return { usedTiles, wildcardPositions };
  }

  function formatRackUsed(usedTiles) {
    return usedTiles
      .slice()
      .sort((a, b) => a.index - b.index)
      .map((tile) => `${tile.letter}${tile.wildcard ? "*" : ""}`)
      .join("");
  }

  function buildResult(word, consumed) {
    return {
      word,
      score: scoreWord(word, consumed.wildcardPositions),
      rackUsed: formatRackUsed(consumed.usedTiles),
      wildcardCount: consumed.usedTiles.filter((tile) => tile.wildcard).length,
    };
  }

  function compareByScore(a, b) {
    return b.score - a.score || b.word.length - a.word.length || a.word.localeCompare(b.word);
  }

  function compareResults(a, b, sortMode) {
    if (sortMode === "alpha") {
      return a.word.localeCompare(b.word) || b.score - a.score || b.word.length - a.word.length;
    }

    if (sortMode === "length") {
      return b.word.length - a.word.length || b.score - a.score || a.word.localeCompare(b.word);
    }

    return compareByScore(a, b);
  }

  function sortResults(results, sortMode) {
    return results.slice().sort((a, b) => compareResults(a, b, sortMode));
  }

  function betterMatch(current, candidate) {
    if (!current) {
      return candidate;
    }

    if (compareByScore(candidate, current) < 0) {
      return candidate;
    }

    if (candidate.wildcardCount < current.wildcardCount) {
      return candidate;
    }

    return current;
  }

  function matchExactPattern(word, pattern, rack) {
    if (word.length !== pattern.length) {
      return null;
    }

    const rackPositions = [];

    for (let index = 0; index < pattern.length; index += 1) {
      const patternLetter = pattern[index];

      if (patternLetter === "_" || patternLetter === "?") {
        rackPositions.push(index);
      } else if (word[index] !== patternLetter) {
        return null;
      }
    }

    const consumed = consumeRackForPositions(word, rackPositions, rack);
    return consumed ? buildResult(word, consumed) : null;
  }

  function matchFragment(word, fragment, rack) {
    let best = null;
    let start = word.indexOf(fragment);

    while (start !== -1) {
      const rackPositions = [];
      const end = start + fragment.length;

      for (let index = 0; index < word.length; index += 1) {
        if (index < start || index >= end) {
          rackPositions.push(index);
        }
      }

      const consumed = consumeRackForPositions(word, rackPositions, rack);

      if (consumed) {
        best = betterMatch(best, buildResult(word, consumed));
      }

      start = word.indexOf(fragment, start + 1);
    }

    return best;
  }

  function matchWord(word, pattern, rack) {
    return /[_?]/.test(pattern) ? matchExactPattern(word, pattern, rack) : matchFragment(word, pattern, rack);
  }

  function matchRackOnly(word, rack) {
    const positions = word.split("").map((_, index) => index);
    const consumed = consumeRackForPositions(word, positions, rack);
    return consumed ? buildResult(word, consumed) : null;
  }

  function wordPassesFilters(word, filters) {
    return (!filters.startsWith || word.startsWith(filters.startsWith)) && (!filters.endsWith || word.endsWith(filters.endsWith));
  }

  function findMatches(options) {
    const rack = parseRack(options.rackInput);
    const patterns = parsePatterns(options.patternsInput);
    const minLength = safePositiveInteger(options.minLength, 2);
    const maxResults = safePositiveInteger(options.maxResults, 50);
    const filters = {
      startsWith: normalizeAffix(options.startsWithInput),
      endsWith: normalizeAffix(options.endsWithInput),
    };
    const groups = {
      [RACK_ONLY_GROUP]: [],
    };

    patterns.forEach((pattern) => {
      groups[pattern] = [];
    });

    options.dictionary
      .map(normalizeWord)
      .filter((word, index, words) => word && word.length >= minLength && words.indexOf(word) === index && wordPassesFilters(word, filters))
      .forEach((word) => {
        const rackOnlyResult = matchRackOnly(word, rack);

        if (rackOnlyResult) {
          groups[RACK_ONLY_GROUP].push(rackOnlyResult);
        }

        patterns.forEach((pattern) => {
          const result = matchWord(word, pattern, rack);

          if (result) {
            groups[pattern].push(result);
          }
        });
      });

    Object.keys(groups).forEach((pattern) => {
      groups[pattern] = sortResults(groups[pattern], options.sortMode).slice(0, maxResults);
    });

    return groups;
  }

  function flattenGroups(groups, sortMode) {
    const byWord = new Map();

    Object.keys(groups).forEach((pattern) => {
      groups[pattern].forEach((result) => {
        const existing = byWord.get(result.word);

        if (!existing) {
          byWord.set(result.word, {
            ...result,
            fragments: [pattern],
          });
          return;
        }

        if (!existing.fragments.includes(pattern)) {
          existing.fragments.push(pattern);
        }

        if (compareByScore(result, existing) < 0) {
          existing.score = result.score;
          existing.rackUsed = result.rackUsed;
          existing.wildcardCount = result.wildcardCount;
        }
      });
    });

    return sortResults(Array.from(byWord.values()), sortMode);
  }

  async function loadDictionary(url, fetcher) {
    const response = await fetcher(url, { cache: "no-store" });

    if (!response.ok) {
      throw new Error(`Dictionary request failed with HTTP ${response.status}`);
    }

    const words = normalizeDictionaryText(await response.text());

    if (words.length === 0) {
      throw new Error("Dictionary loaded, but no A-Z words were found.");
    }

    return words;
  }

  async function loadDictionaryFromSources(sources, fetcher) {
    const sourceList = sources && sources.length ? sources : DEFAULT_DICTIONARY_SOURCES;
    const loadWith = fetcher || fetch;
    const errors = [];

    for (const source of sourceList) {
      try {
        return {
          words: await loadDictionary(source.url, loadWith),
          source: {
            label: source.label || source.url,
            sample: Boolean(source.sample),
            url: source.url,
          },
        };
      } catch (error) {
        errors.push(`${source.url}: ${error.message}`);
      }
    }

    throw new Error(errors.join("; "));
  }

  async function readDictionaryFile(file) {
    const words = normalizeDictionaryText(await file.text());

    if (words.length === 0) {
      throw new Error("No A-Z words were found in this file.");
    }

    return {
      words,
      source: {
        label: file.name,
        sample: false,
        uploaded: true,
      },
    };
  }

  function loadStoredDictionary(storage) {
    const raw = storage.getItem(STORED_DICTIONARY_KEY);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw);
    const words = Array.isArray(parsed.words) ? parsed.words.map(normalizeWord).filter(Boolean) : [];

    if (words.length === 0) {
      storage.removeItem(STORED_DICTIONARY_KEY);
      return null;
    }

    return {
      words,
      source: {
        label: `saved ${parsed.label || "dictionary"}`,
        sample: false,
        stored: true,
      },
    };
  }

  function saveStoredDictionary(storage, dictionarySnapshot) {
    storage.setItem(
      STORED_DICTIONARY_KEY,
      JSON.stringify({
        label: dictionarySnapshot.source.label || "dictionary",
        words: dictionarySnapshot.words,
      }),
    );
  }

  function clearStoredDictionary(storage) {
    storage.removeItem(STORED_DICTIONARY_KEY);
  }

  function createElement(tagName, className, text) {
    const element = document.createElement(tagName);

    if (className) {
      element.className = className;
    }

    if (text !== undefined) {
      element.textContent = text;
    }

    return element;
  }

  function makeSafeId(value, index) {
    return `${String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "group"}-${index}`;
  }

  function renderEmptyState(elements, title, message) {
    elements.results.replaceChildren();
    elements.emptyState.hidden = false;
    elements.emptyState.querySelector("h2").textContent = title;
    elements.emptyState.querySelector("p").textContent = message;
  }

  function renderResults(elements, groups) {
    const patterns = Object.keys(groups);
    elements.results.replaceChildren();
    elements.emptyState.hidden = patterns.length > 0;

    if (patterns.length === 0) {
      renderEmptyState(elements, "Add at least one fragment", "Use one line per fragment or pattern.");
      return;
    }

    patterns.forEach((pattern, index) => {
      const matches = groups[pattern];
      const group = createElement("section", "fragment-group");
      const heading = createElement("button", "fragment-heading fragment-toggle");
      const title = createElement("h2", null, pattern);
      const count = createElement("span", "count-pill", `${matches.length} match${matches.length === 1 ? "" : "es"}`);
      const content = createElement("div", "fragment-content");
      const contentId = makeSafeId(pattern, index);

      heading.type = "button";
      heading.setAttribute("aria-expanded", "true");
      heading.setAttribute("aria-controls", contentId);
      content.id = contentId;
      heading.append(title, count);
      group.append(heading);

      if (matches.length === 0) {
        content.append(createElement("p", "group-empty", "No matches for this fragment."));
      } else {
        const rows = createElement("div", "result-rows");

        matches.forEach((match) => {
          const row = createElement("article", "result-row");
          const word = createElement("div", "word", match.word);
          const score = createElement("div", "score", String(match.score));
          const rackUsed = createElement("div", "rack-used");
          const rackLabel = createElement("span", null, "Rack used: ");
          const rackValue = createElement("strong", null, match.rackUsed || "none");

          rackUsed.append(rackLabel, rackValue);
          row.append(word, score, rackUsed);
          rows.append(row);
        });

        content.append(rows);
      }

      heading.addEventListener("click", () => {
        const isExpanded = heading.getAttribute("aria-expanded") === "true";
        heading.setAttribute("aria-expanded", String(!isExpanded));
        content.hidden = isExpanded;
      });

      group.append(content);
      elements.results.append(group);
    });
  }

  function renderFlatResults(elements, matches) {
    elements.results.replaceChildren();
    elements.emptyState.hidden = matches.length > 0;

    if (matches.length === 0) {
      renderEmptyState(elements, "No matches yet", "Try another rack, fragment, or word filter.");
      return;
    }

    const group = createElement("section", "fragment-group");
    const heading = createElement("div", "fragment-heading");
    const title = createElement("h2", null, "All results");
    const count = createElement("span", "count-pill", `${matches.length} match${matches.length === 1 ? "" : "es"}`);
    const rows = createElement("div", "result-rows");

    heading.append(title, count);
    group.append(heading);

    matches.forEach((match) => {
      const row = createElement("article", "result-row");
      const word = createElement("div", "word", match.word);
      const score = createElement("div", "score", String(match.score));
      const details = createElement("div", "rack-used");
      const rackLabel = createElement("span", null, "Rack used: ");
      const rackValue = createElement("strong", null, match.rackUsed || "none");
      const fragments = createElement("span", null, ` | Matches: ${match.fragments.join(", ")}`);

      details.append(rackLabel, rackValue, fragments);
      row.append(word, score, details);
      rows.append(row);
    });

    group.append(rows);
    elements.results.append(group);
  }

  function initApp() {
    const elements = {
      form: document.querySelector("#search-form"),
      rackInput: document.querySelector("#rack-input"),
      patternsInput: document.querySelector("#patterns-input"),
      minLengthInput: document.querySelector("#min-length-input"),
      maxResultsInput: document.querySelector("#max-results-input"),
      startsWithInput: document.querySelector("#starts-with-input"),
      endsWithInput: document.querySelector("#ends-with-input"),
      groupModeInput: document.querySelector("#group-mode-input"),
      sortModeInput: document.querySelector("#sort-mode-input"),
      dictionaryFileInput: document.querySelector("#dictionary-file-input"),
      rememberDictionaryInput: document.querySelector("#remember-dictionary-input"),
      clearDictionaryButton: document.querySelector("#clear-dictionary-button"),
      searchButton: document.querySelector("#search-button"),
      statusMessage: document.querySelector("#status-message"),
      emptyState: document.querySelector("#empty-state"),
      results: document.querySelector("#results"),
    };

    let dictionary = [];

    function setStatus(message, isError) {
      elements.statusMessage.textContent = message;
      elements.statusMessage.classList.toggle("error", Boolean(isError));
    }

    function setDictionary(words, source) {
      dictionary = words;
      elements.searchButton.disabled = false;

      const wordCount = dictionary.length.toLocaleString();
      const sourceLabel = source.label || "dictionary";
      const sampleNote = source.sample ? " Sample fallback only." : "";

      setStatus(`Loaded ${wordCount} words from ${sourceLabel}.${sampleNote}`, false);
      elements.clearDictionaryButton.hidden = !source.stored;
      renderEmptyState(elements, "Ready to search", "Enter rack letters and one fragment per line.");
    }

    function handleSearch() {
      if (dictionary.length === 0) {
        renderEmptyState(elements, "Dictionary unavailable", "The word list could not be loaded.");
        return;
      }

      const maxResults = safePositiveInteger(elements.maxResultsInput.value, 50);
      const sortMode = elements.sortModeInput.value;
      const groups = findMatches({
        rackInput: elements.rackInput.value,
        patternsInput: elements.patternsInput.value,
        startsWithInput: elements.startsWithInput.value,
        endsWithInput: elements.endsWithInput.value,
        minLength: elements.minLengthInput.value,
        maxResults,
        sortMode,
        dictionary,
      });

      if (elements.groupModeInput.value === "flat") {
        renderFlatResults(elements, flattenGroups(groups, sortMode).slice(0, maxResults));
      } else {
        renderResults(elements, groups);
      }
    }

    elements.form.addEventListener("submit", (event) => {
      event.preventDefault();
      handleSearch();
    });

    elements.clearDictionaryButton.addEventListener("click", () => {
      try {
        clearStoredDictionary(window.localStorage);
        elements.clearDictionaryButton.hidden = true;
        setStatus("Forgot the saved dictionary on this device. Reload to use the hosted fallback.", false);
      } catch (error) {
        setStatus(`Could not forget the saved dictionary. ${error.message}`, true);
      }
    });

    elements.dictionaryFileInput.addEventListener("change", () => {
      const file = elements.dictionaryFileInput.files[0];

      if (!file) {
        return;
      }

      elements.searchButton.disabled = true;
      setStatus(`Loading ${file.name}...`, false);

      readDictionaryFile(file)
        .then(({ words, source }) => {
          setDictionary(words, source);

          if (elements.rememberDictionaryInput.checked) {
            try {
              saveStoredDictionary(window.localStorage, { words, source });
              elements.clearDictionaryButton.hidden = false;
              setStatus(`Loaded and remembered ${words.length.toLocaleString()} words from ${source.label}.`, false);
            } catch (error) {
              setStatus(`Loaded ${words.length.toLocaleString()} words from ${source.label}, but could not remember it. ${error.message}`, true);
            }
          }

          handleSearch();
        })
        .catch((error) => {
          elements.searchButton.disabled = dictionary.length === 0;
          setStatus(`Could not load ${file.name}. ${error.message}`, true);
        });
    });

    try {
      const storedDictionary = loadStoredDictionary(window.localStorage);

      if (storedDictionary) {
        setDictionary(storedDictionary.words, storedDictionary.source);
        return;
      }
    } catch (error) {
      try {
        clearStoredDictionary(window.localStorage);
      } catch (storageError) {
        // Continue to hosted fallback when browser storage is unavailable.
      }
    }

    loadDictionaryFromSources(DEFAULT_DICTIONARY_SOURCES)
      .then(({ words, source }) => {
        setDictionary(words, source);
      })
      .catch((error) => {
        elements.searchButton.disabled = true;
        setStatus(`Could not load a dictionary. ${error.message}`, true);
        renderEmptyState(elements, "Dictionary unavailable", "Add nwl2023.txt, dictionary.txt, or load a text file.");
      });
  }

  return {
    DEFAULT_DICTIONARY_SOURCES,
    LETTER_SCORES,
    clearStoredDictionary,
    flattenGroups,
    loadDictionaryFromSources,
    loadStoredDictionary,
    normalizeDictionaryText,
    normalizeAffix,
    normalizeWord,
    parsePatterns,
    parseRack,
    readDictionaryFile,
    saveStoredDictionary,
    scoreWord,
    findMatches,
    initApp,
  };
});

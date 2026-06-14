# Crossplay Word Helper

A small static, mobile-first helper for finding words from rack letters and board fragments. It uses plain HTML, CSS, and JavaScript, can load a full licensed word list, and works on GitHub Pages.

## Files

- `index.html` - app markup
- `styles.css` - mobile-first styling
- `app.js` - dictionary loading, matching, filtering, scoring, and rendering
- `dictionary.txt` - public general English fallback dictionary
- `words.txt` - tiny last-resort sample dictionary
- `scripts/extract_zyzzyva_nwl2023.py` - local helper for extracting a private `nwl2023.txt` from NASPA Zyzzyva
- `README.md` - local testing and deployment notes

## Local Testing

Because the app fetches dictionary files, open it through a local web server instead of opening `index.html` directly.

From this folder, run one of these commands:

```bash
python3 -m http.server 8000
```

or:

```bash
npx serve .
```

Then open:

```text
http://localhost:8000
```

## Dictionary Sources

The app tries these same-origin text files in order:

1. `nwl2023.txt`
2. `dictionary.txt`
3. `words.txt`

`dictionary.txt` is generated from Alan Beale's public-domain 12dicts `International/3of6game.txt` list. That source is described as a list for word games, and this project normalizes it to uppercase A-Z words with annotation markers removed. It is a general English fallback, not an official Scrabble or NYT Crossplay lexicon.

`words.txt` is intentionally small and only keeps the app usable if both richer sources are missing.

NWL2023 is the current NASPA North American tournament lexicon. NASPA says electronic editions are available to members through Member Services and that developers should contact NASPA for software/licensing details: <https://www.scrabbleplayers.org/w/NWL2023>.

Safe ways to use NWL2023:

- Private browser use: download or extract the NWL2023 text file if you have access, then load it with the app's **Dictionary file** control. Leave **Remember on this device** checked to store the normalized word list in your browser for future visits.
- Local Zyzzyva extraction: download the NASPA Zyzzyva installer ZIP and run the helper below to create a private `nwl2023.txt`.
- Same-origin hosting: place a licensed file named `nwl2023.txt` next to `index.html` only if your use allows hosting or redistribution.
- Public GitHub Pages: do not publish the full NWL2023 list unless you have permission to redistribute it.

To extract NWL2023 from a downloaded NASPA Zyzzyva installer ZIP:

```bash
python3 scripts/extract_zyzzyva_nwl2023.py ~/Downloads/NASPAZyzzyva342.zip
```

The helper was tested with the Linux NASPA Zyzzyva ZIP and requires `bsdtar`. The generated `nwl2023.txt` is ignored by git. Keep it private unless NASPA grants permission to redistribute it.

On the hosted GitHub Pages app, the easiest private workflow is:

1. Open the app.
2. Choose your local `nwl2023.txt` with **Dictionary file**.
3. Keep **Remember on this device** checked.
4. On later visits from the same browser, the app loads the saved private dictionary before the public fallback.

Use **Forget saved dictionary** to remove the saved copy from that browser.

## Example Search

Use this rack:

```text
ZOSDAGT
```

Use these fragments and patterns:

```text
XI
OW
_IGHT
```

Expected sample results include:

- `XI` finds words such as `TAXIS`, `AXIS`, and `TAXI`.
- `OW` finds words such as `STOW`, `TOWS`, `SOW`, and `TOW`.
- `_IGHT` finds words such as `SIGHT` and `TIGHT`.

## Controls

- **Starts with** filters final words by prefix.
- **Ends with** filters final words by suffix.
- **Group results** can show results by fragment or as one combined list.
- **Sort results** can sort by score, word length, or alphabetically.
- **Dictionary file** loads a local newline-separated `.txt` word list in the browser.
- **Remember on this device** stores an uploaded dictionary in browser storage for future visits.
- **Rack only** results show words made entirely from the rack, without using board fragments.
- In grouped mode, click a result header to collapse or expand that group.

## Matching Rules

- A letters-only fragment, such as `OW`, matches words containing those letters in that exact order anywhere in the word.
- A pattern using `_` or `?`, such as `S__RH` or `S??RH`, matches exact positions.
- Fixed fragment or pattern letters are treated as board letters and do not need rack tiles.
- Any other letters in the word must be available from the rack.
- Rack letters are consumed once.
- Rack `?` and `*` are blank tiles and can stand for any letter.
- Blank tiles score `0`; other letters use standard English Scrabble values.

## Word List Format

Use a newline-separated text file.

Requirements for dictionary entries:

- One entry per line.
- Plain word lists can contain one word per line.
- Zyzzyva-style lines can contain a word followed by definitions; the app reads the first token.
- English A-Z words are normalized to uppercase.
- Lines whose first token contains punctuation, spaces, digits, or other characters are ignored.

## GitHub Pages Deployment

1. Create a GitHub repository.
2. Push these files to the repository.
3. Add `nwl2023.txt` only if you have permission to host that list.
4. In GitHub, go to **Settings > Pages**.
5. Under **Build and deployment**, choose **Deploy from a branch**.
6. Select the `main` branch and the repository root.
7. Save the settings.
8. Open the generated GitHub Pages URL after the first deployment finishes.

No build step is required.

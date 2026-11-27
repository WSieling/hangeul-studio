# Hangeul Studio

This simple app was created by a new student of Korean to support learning both
Hangeul and the Korean language.

Hangeul Studio is a local Korean-learning application for composing Hangul syllables, listening with browser speech synthesis, and maintaining a personal vocabulary list. It consists of a React/TypeScript frontend, an ASP.NET Core API, and a local SQLite database.

## Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0)
- [Node.js](https://nodejs.org/) with npm

Verify the tools from Windows PowerShell:

```powershell
dotnet --version
node --version
npm --version
```

## Install and restore

```powershell
Set-Location .\hangeul-studio
dotnet restore .\KoreanLearning.slnx

Set-Location .\frontend
npm ci
```

`npm ci` installs the exact dependency versions recorded in `frontend\package-lock.json`.

## Run locally

### Single-server launcher

The recommended launcher builds the React app into the ASP.NET Core server,
starts the server, waits for its health endpoint, and opens the browser:

```powershell
Set-Location .\hangeul-studio
.\Start-HangeulStudio.ps1
```

The Composer opens at `http://localhost:5161/composer`. Practice is available
at `http://localhost:5161/practice`, and Vocabulary is available at
`http://localhost:5161/vocabulary`. Direct browser refreshes on these routes
are handled by the ASP.NET Core SPA fallback. Use
`-SkipBuild` to reuse existing build output or `-Debug` to open a visible
backend console.

### Separate development servers

For frontend hot-module replacement, run the backend and frontend in separate
PowerShell windows.

### 1. Start the backend

```powershell
Set-Location .\hangeul-studio
dotnet run --project .\backend\KoreanLearning.Api\KoreanLearning.Api.csproj --launch-profile http
```

The API listens at `http://localhost:5161`. Its health endpoint is `http://localhost:5161/api/health`.

### 2. Start the frontend

```powershell
Set-Location .\hangeul-studio\frontend
npm run dev -- --host localhost --port 5173 --strictPort
```

Open `http://localhost:5173/composer`. During development, Vite proxies `/api` requests to `http://localhost:5161`. The explicit port is important because the backend's development CORS origin is configured for `http://localhost:5173`.

## Using the application

### Compose Hangul

1. Select an initial consonant.
2. Select a vowel.
3. Select the final:
   - Choose **∅ / no batchim** for a syllable with a blank final.
   - Click a final consonant normally for a single batchim.
   - Hold **Shift** while clicking the first and second final consonants to form a valid double batchim. The interface highlights valid continuations and reports invalid pairs.

Each completed syllable is appended to the shared text area. You can also type directly, add spaces or punctuation, delete the last character, or clear the text.

Select **Translate** beneath **Composed Korean text** to open the current
Korean text and its English translation in a dialog. The action uses the same
optional Azure Translator configuration as the vocabulary Save dialog.

Select **Bulk save** to open a blank vocabulary form. Each successful save
clears the fields and keeps the dialog open so additional entries can be added
without reopening it.

The tag picker shows all existing tags in a scrollable list and filters that
list as you type.

Create and Practice share a compact two-column workspace on wider screens and
stack on smaller screens. Select **Save** beside the composed text to open the
vocabulary form.

### Listen

Speech uses the browser's Web Speech API; no speech service runs in the backend. Available features are:

- Korean voice selection, remembered in browser local storage
- Full-text or word-by-word playback
- One to five repetitions
- Speed, pitch, and volume controls
- Play, pause, resume, stop, and replay

The main playback actions are compact icon buttons. Select the gear button to
open voice and playback settings.

Voice availability and quality depend on the browser and voices installed by the operating system. Only voices whose language begins with `ko` are offered. Some browsers do not support speech synthesis, load voices slowly, or expose no Korean voice; in those cases playback is unavailable. Word-by-word mode splits text at whitespace and punctuation rather than performing linguistic Korean word analysis.

Malformed voices whose names contain `undefined` are rejected because recent
Edge versions can expose broken online voices that complete without producing
audio. Update Edge or install a Korean speech voice in Windows if the app
reports unusable voice metadata.

### Save vocabulary

The Save dialog stores:

- Korean text (required)
- English meaning (required)
- Revised Romanization (required and editable)
- Pronunciation notes (optional)
- Existing or newly created tags (optional)
- Automatically managed creation and update timestamps

Saving rejects an existing Korean text value regardless of its English
translation, ignoring surrounding whitespace. Editing an entry does not
conflict with itself, but cannot be changed to use another entry's Korean text.

Romanization is generated locally as an editable learning aid. When Azure AI
Translator is configured, English translation starts when a new Save dialog
opens. Missing configuration or translation failure never prevents manual
entry and saving.

Generated romanization separates Hangul syllables with hyphens. In bulk-save
mode it updates while Korean text is entered, but stops regenerating after the
romanization field is manually edited.

### Browse and play vocabulary

Open `http://localhost:5161/vocabulary` or select **Vocabulary** in the header.
The page supports searching, tag filtering, individual entry playback, shared
speech settings, editing, deletion, and loading an entry back into the
composer. Cards display Korean, romanization, English, optional pronunciation
notes, and tags.

This is a local, single-user application: it has no accounts, authentication,
authorization, synchronization, or multi-user isolation.

### Practice vocabulary

Open `http://localhost:5161/practice` or select **Practice** in the header. A
practice session:

- Shows one saved Hangul entry and up to 20 unique English meanings.
- Gives three attempts and disables each incorrect choice after selection.
- Reveals the correct translation after the third wrong answer.
- Uses **Next question** after either a correct answer or three wrong answers.
- Provides Korean playback through the shared speech controls and settings.
- Reveals romanization and tags through **Hint**.
- Reveals romanization and tags after a correct answer without counting that
  automatic reveal as a used hint.
- Tracks correct, missed, and hint counts while cycling through every entry
  once before reshuffling.

At least two distinct English meanings are required. Practice progress is kept
only for the current visit to the page and resets after leaving or refreshing.

### Practice speaking

Select **Speaking** on the Practice page to translate saved English prompts
into spoken Korean. The app sends microphone audio directly from the browser
to Azure Speech Translation, displays the recognized Korean and English
back-translation, and calculates a local 0–100 similarity score against the
original English prompt.

Use **Exclude tags** to remove entries with selected tags from the speaking
deck. Speaking practice cycles through every remaining entry once before
reshuffling. Retry does not count toward the session average; **Next prompt**
accepts the latest score.

The score combines normalized English word overlap and character similarity.
It provides consistent partial credit but is not a pronunciation score or a
human semantic evaluation, so valid synonyms and alternate translations may
score lower than expected. The saved Korean reference is hidden until the
attempt is complete.

Speaking practice requires microphone permission, the pinned Azure Speech
browser SDK, and an Azure Speech resource. It uses the same configuration as
the ClosedCaptions app:

```powershell
[Environment]::SetEnvironmentVariable('AZURE_SPEECH_KEY', '<your-key>', 'User')
[Environment]::SetEnvironmentVariable('AZURE_SPEECH_REGION', '<your-region>', 'User')
```

Restart Hangeul Studio after changing these variables. Azure Translator remains
configured separately through `AzureTranslator__Key`,
`AzureTranslator__Endpoint`, and `AzureTranslator__Region`.

Download or refresh the verified SDK asset with:

```powershell
.\scripts\Get-AzureSpeechSdk.ps1
```

Raw microphone audio is not stored by Hangeul Studio or written to SQLite.

### Import the Markdown vocabulary file

With Hangeul Studio running, import `korean_current_vocab.md` using PowerShell 7:

```powershell
Set-Location .\hangeul-studio
pwsh -NoProfile -File .\Import-VocabularyMarkdown.ps1
```

Use `-WhatIf` to preview the import. Markdown section names become tags,
table pronunciation becomes romanization, “Sounds like” text becomes
pronunciation notes, and sample sentences are included. Re-running the script
merges entries with matching Korean text and can enrich missing tags or notes.

### Optional Azure translation

Keep credentials outside source control. Set these environment variables before
starting the backend or launcher:

```powershell
$env:AzureTranslator__Key = '<your Azure Translator key>'
$env:AzureTranslator__Endpoint = 'https://api.cognitive.microsofttranslator.com'
$env:AzureTranslator__Region = '<your resource region>' # optional for global resources
```

Blank values and placeholders such as `YOUR_KEY_HERE` are treated as not
configured. The key is used only by the C# backend and is never sent to the
browser.

## Database, backup, and reset

Vocabulary data is stored at:

```text
backend\KoreanLearning.Api\App_Data\korean-learning.db
```

The backend creates the directory, database, and schema automatically on startup. The database is ignored by Git and is not included in source control.

Stop the backend before copying, replacing, or deleting the database. Copying the file while the API is writing may produce an inconsistent backup. A backup contains the complete local vocabulary; restoring it replaces the current vocabulary.

Example backup:

```powershell
Copy-Item `
  .\backend\KoreanLearning.Api\App_Data\korean-learning.db `
  .\backend\KoreanLearning.Api\App_Data\korean-learning.backup.db
```

To reset all vocabulary, stop the backend and delete the database:

```powershell
Remove-Item .\backend\KoreanLearning.Api\App_Data\korean-learning.db
```

The next backend start creates an empty database. Resetting permanently removes all entries unless you made a backup.

## Build, test, and lint

Run backend commands from the repository root:

```powershell
Set-Location .\hangeul-studio
dotnet build .\KoreanLearning.slnx
dotnet test .\KoreanLearning.slnx
```

Run frontend commands from `frontend`:

```powershell
Set-Location .\hangeul-studio\frontend
npm run build
npm test
npm run lint
```

`npm run build` performs the TypeScript build and writes the production bundle
to `backend\KoreanLearning.Api\wwwroot` so ASP.NET Core can serve the complete
application. `npm test` runs the Vitest suite once.

## Project layout

```text
KoreanLearning.slnx
backend\
  KoreanLearning.Api\          ASP.NET Core API, SQLite schema, and repository
    App_Data\                   Runtime SQLite database (created automatically)
    Data\                       SQLite persistence code
    Endpoints\                  Health and vocabulary HTTP endpoints
    Models\                     Vocabulary domain records and filters
    wwwroot\                    Generated React production bundle
  KoreanLearning.Api.Tests\    API and SQLite repository tests
frontend\
  public\                      Static browser assets
  src\
    api\                       Vocabulary API client
    components\                Composer, speech, and vocabulary UI
    composer\                  Hangul composition rules and jamo data
    romanization\              Revised Romanization generator
    speech\                    Browser speech adapter and playback controller
```

## Troubleshooting

### Vocabulary service is offline

Composition and speech can still work without the API, but vocabulary operations cannot. Confirm the backend PowerShell window is running, then open `http://localhost:5161/api/health`; it should return JSON with `"status": "ok"`. Restart the backend with the documented `--launch-profile http` command and use **Retry connection** in the app.

### CORS or failed API requests

Use exactly `http://localhost:5173` for the frontend and `http://localhost:5161` for the backend. Do not substitute `127.0.0.1`, another Vite port, or the HTTPS backend profile without also changing the proxy/CORS configuration. If port 5173 is occupied, stop the conflicting process rather than allowing Vite to select another port.

### No Korean voice

Use a browser that supports the Web Speech API and install or enable a Korean text-to-speech voice in Windows, then fully restart the browser. The app only lists `ko` language voices reported by the browser. If the browser exposes no Korean voice, the app cannot synthesize Korean itself; changing the backend will not add one.

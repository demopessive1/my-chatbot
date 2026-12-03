# Ember — Personal Gemini Chat (v2)

A private, single-user chat site powered by the free Google Gemini API.
No backend. Your API key, settings and chats stay in your own browser.

## Update an existing site
In your GitHub repo: **Add file → Upload files** → drag in `index.html`, `style.css`, `app.js`, `README.md` → **Commit changes**.
Wait 1–2 minutes, then hard-refresh the site (Ctrl + Shift + R). Your chats and settings stay.

## First-time setup
1. Get a free key: https://aistudio.google.com → **Get API key**.
2. Upload these files to a **Public** GitHub repo.
3. Repo **Settings → Pages** → Branch `main`, folder `/ (root)` → **Save**.
4. Open `https://YOUR-USERNAME.github.io/REPO-NAME/`, click the logo 5 times quickly, create a password, paste your key, **Save**.

## Features
- Live model list from your key (Settings → Model → **Refresh**)
- Auto-switch to another free model when one is busy
- Copy and Edit on your messages; Copy and Regenerate on replies
- Writing boxes: asked-for texts (emails, posts, prompts…) appear in a separate box with a Copy button
- Code blocks with Copy, chat search, rename, delete
- Response style presets: Precise / Focused / Balanced / Creative
- Shortcuts: Enter send · Shift+Enter new line · Esc stop · Ctrl+Shift+O new chat

## Notes
- Never put your API key in the code.
- New device or browser = log in and add the key again.
- Clearing browser data deletes chats and settings.
